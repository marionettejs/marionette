import { compile, createMessage, createNode } from '@formkit/core';
import { inputs as nativeInputs, runtimeProps } from '@formkit/inputs';
import { createObserver } from '@formkit/observer';
import { camel, cloneAny, eq, shallowClone, slugify } from '@formkit/utils';
import { createFormKitHelpers } from '../helpers/helper-components.mjs';
import { diagnostics } from '../runtime/diagnostics.mjs';
import { nativeFormKitFactory } from '../runtime/provider-scope.mjs';
import { subscribeReactiveStore } from '../runtime/upstream-bindings.mjs';
import { resolveComponentLibrary } from '../schema/component-library.mjs';
import { createFormKitProviders } from '../schema/provider-components.mjs';
import { renderSchemaSlot } from '../schema/root-slots.mjs';
import { createLayoutController } from '../schema/schema-layout.mjs';
import { schemaChildScope } from '../schema/schema.mjs';
import { authoredComponentSlots, destroyWithRemovalRoot, renderSections } from '../schema/section-renderer.mjs';
import { createFormKitStructuralComponents } from '../schema/structural-components.mjs';
import { createInputCompletion } from '../state/input-completion.mjs';
import { displayContents, insertNode, removeNode } from '../utils/dom-operations.mjs';
import { defineScopeProperties, enumerableKeys } from '../utils/scope-properties.mjs';

function validateSlot(schema) {
  if (Array.isArray(schema)) {schema.forEach(validateSlot);return;}
  if (typeof schema === 'string' && schema.startsWith('$')) {compile(schema);return;}
  if (schema == null || typeof schema !== 'object') {return;}
  if (!Object.hasOwn(schema,'$formkit')) {for (const key of Object.keys(schema)) {if (!(key === 'slots' && Object.hasOwn(schema,'$cmp')) && !['$el','$cmp','props','attrs','children','if','then','else','bind','meta','for'].includes(key)) {throw new TypeError(`Unsupported slot schema key: ${key}`);}}}
  if (schema.$el !== undefined && schema.$el !== null && typeof schema.$el !== 'string') {throw new TypeError('Slot tags must be strings');}
  for (const key of ['if','bind']) {if (typeof schema[key] === 'string' && schema[key].startsWith('$')) {compile(schema[key]);}}
  for (const value of Object.values(schema.attrs ?? {})) {if (typeof value === 'string' && value.startsWith('$')) {compile(value);} else if (value && typeof value === 'object') {for (const part of Object.values(value)) {if (typeof part === 'string' && part.startsWith('$')) {compile(part);}}}}
  for (const key of ['children','then','else']) {if (key in schema) {validateSlot(schema[key]);}}
  if (Object.hasOwn(schema,'$cmp')) {for (const content of Object.values(schema.slots ?? {})) {validateSlot(content);}}
}
export function validateFields(specs, definitions = nativeInputs) {
  if (!Array.isArray(specs)) {throw new TypeError('Fields must be an array');}
  const names = new Set();
  for (const spec of specs) {
    const type = spec.type ?? 'text';// Core library plugins resolve and validate registered input types.
    if (spec.name !== undefined) {if (names.has(spec.name)) {throw new TypeError('Unique sibling names required');}names.add(spec.name);}
    if (Array.isArray(spec.children) || type === 'group' || type === 'list') {validateFields(spec.children ?? [],definitions);} else if (spec.children) {if (Array.isArray(spec.children) || typeof spec.children !== 'object') {throw new TypeError('Input children must be named schema slots');} for (const value of Object.values(spec.children)) {validateSlot(value);}}
  }
}

function applyErrorProps(node,spec,previous) {
  if (!previous || previous.errors !== spec.errors) {
    node.store.apply((spec.errors ?? []).map(value=>createMessage({key: slugify(value),type: 'error',value,meta: {source: 'prop'}})),message=>message.type === 'error' && message.meta.source === 'prop');
  }
  if (node.type !== 'input' && (!previous || previous.inputErrors !== spec.inputErrors)) {
    const source = `${node.name}-prop`,errors = {};
    for (const [key,value] of Object.entries(spec.inputErrors ?? {})) {errors[key] = (Array.isArray(value) ? value : [value]).map(messageValue=>createMessage({key: messageValue,type: 'error',value: messageValue,meta: {source}}));}
    if (!Object.keys(errors).length) {node.clearErrors(true,source);}
    node.store.apply(errors,message=>message.type === 'error' && message.meta.source === source);
  }
}
function modelValue(spec) {return spec.modelValue !== undefined ? spec.modelValue : spec.value;}
function isModeled(spec) {return spec.modelValue !== undefined || spec.value !== undefined || typeof spec.onUpdateModelValue === 'function' || typeof spec['onUpdate:modelValue'] === 'function';}
export function schemaFor(node,sections) {const schema = node.props.definition.schema;return typeof schema === 'function' ? schema({...sections ?? {}}) : schema;}

function changedEntries(next,previous) {
  const entries = Object.entries(next);
  return previous ? entries.filter(([key,value])=>!Object.is(value,previous[key])) : entries;
}

export function createField(node,spec,view,initial,renderDefault,present,ownerEl) {
  try {
    return initializeField(node,spec,view,initial,renderDefault,present,ownerEl);
  } catch (error) {
    // A field that never reached its owner cannot remain in the form's Core tree.
    if (node.context) {
      try {node.destroy();} catch { /* Preserve the construction error. */ }
    }
    throw error;
  }
}

function initializeField(node,spec,view,initial,renderDefault,present,ownerEl) {
  const Dom = view._formKitDom, el = ownerEl ?? Dom.createElement('div');Dom.setAttributes(el, {'data-mnjs-formkit-field': String(node.name)});
  const initialVisibility = nativeProps(spec,node.props.definition);
  const initialDefinitionProps = node.props.definition.props ?? [];
  const initialPromotedKeys = Array.isArray(initialDefinitionProps) ? initialDefinitionProps : Object.keys(initialDefinitionProps);
  let declaredAttrKeys = Object.keys(initialVisibility.attrs).filter(key => key !== 'validationVisibility' && !initialPromotedKeys.includes(key));
  let declaredVisibility = initialVisibility.props.validationVisibility !== undefined ? initialVisibility.props.validationVisibility : initialVisibility.attrs.validationVisibility;
  let ownsVisibility = declaredVisibility !== undefined && Object.hasOwn(node.props,'validationVisibility') && eq(node.props.validationVisibility,declaredVisibility);
  const visibilityReceipt = node.on('prop:validationVisibility',event=>{if (event.origin === node) {ownsVisibility = false;}});
  const children = new Map(),slots = {},slotControllers = new Set();const defaultScopes = new Map();let redrawing = false;let anchor,dead = false,renderer,currentSlots = spec.children ?? {},currentLibrary = spec.library;
  function renderSlot(name) {
    return ({parent,before,context,locals})=>{
      let host,active,observer,closed = false,scopeSpec = field.spec;
      const update = (schema,nextSpec = field.spec)=>{
        scopeSpec = nextSpec;
        // Equivalent reconstructed slots keep their component/Core owners.
        if (active?.setSchema(schema)) {active.refresh();return;}
        const nextHost = Dom.createElement('span');Dom.setAttributes(nextHost, {'data-mnjs-formkit-slot': name});
        const nextObserver = createObserver(view.node),data = Object.create(view._schemaData);let nextRenderer;
        Object.defineProperty(data,'values',{get: ()=>nextObserver.value});
        const keys = new Set();
        for (const source of [scopeSpec.__schemaData, scopeSpec.__schemaScope, locals]) {
          for (const key of enumerableKeys(source)) {
            keys.add(key);
          }
        }
        defineScopeProperties(data, [...keys].filter(key => key !== 'values' && key !== 'slots'), key => {
          const source = key in locals ? locals : key in (scopeSpec.__schemaScope ?? {}) ? scopeSpec.__schemaScope : scopeSpec.__schemaData;
          return source?.[key];
        });
        try {
          nextRenderer = renderSections({Dom,host: nextHost,schema,context,metrics: view[diagnostics],configScope: view._configScopes.get(node),domRoot: node.props.__root,parentNode: view._schemaParent ? node : undefined,components: resolveComponentLibrary(node,view.components,currentLibrary),data});
          nextObserver.watch(()=>nextRenderer.update());
          if (host) {
            const previousObserver = observer, previousRenderer = active;
            observer = undefined;active = undefined;
            previousObserver?.kill();previousRenderer?.destroy();Dom.replaceEl(nextHost,host);
          } else {insertNode(Dom,parent,nextHost,before);}
        } catch (error) {
          // The replacement is not owned by the controller until installation succeeds.
          try {nextObserver.kill();} catch { /* Preserve the installation error. */ }
          try {nextRenderer?.destroy();} catch { /* Preserve the installation error. */ }
          try {if (nextHost.parentNode) {removeNode(Dom,nextHost);}} catch { /* Preserve the installation error. */ }
          throw error;
        }
        host = nextHost;active = nextRenderer;observer = nextObserver;
      };
      const controller = {name,update,setScope(next) {scopeSpec = next;active?.refresh();},refresh() {if (!closed) {active?.refresh();}},refreshScope() {if (!closed) {active?.update();}},destroy(remove = true,bulkRemovalRoot) {if (closed) {return;}closed = true;observer?.kill();active?.destroy(remove,bulkRemovalRoot);if (remove) {removeNode(Dom,host);}slotControllers.delete(controller);}};
      update(currentSlots[name]);slotControllers.add(controller);const destroy = remove=>controller.destroy(remove);destroy[destroyWithRemovalRoot] = root=>controller.destroy(false,root);return destroy;
    };
  }
  const disposeDefault = (content,remove,bulkRoot) => {
    if (bulkRoot) {content.outlet?.[destroyWithRemovalRoot](bulkRoot);} else {content.outlet?.destroy(remove);}
  };
  if (renderDefault) {
    slots.default = ({parent,before,locals})=>{
      const parentNode = locals?.node ?? node;
      // The definition owns the row's lexical slot arguments. Forward their
      // current values without replacing the child outlet or its Core parent.
      const scope = () => ({...Object.fromEntries(enumerableKeys(locals).map(key=>[key,locals[key]])), node: parentNode});
      let content = defaultScopes.get(parentNode);
      if (!content) {
        const host = Dom.createElement('span');displayContents(Dom,host);
        content = {host,outlet: renderDefault(host,null,scope())};
        defaultScopes.set(parentNode,content);
      }
      content.active = true;insertNode(Dom,parent,content.host,before);let closed = false;
      const update = () => content.outlet?.update(scope());
      const destroy = (remove = true,bulkRemovalRoot)=>{
        if (closed) {return;}
        closed = true;content.active = false;
        if (remove) {removeNode(Dom,content.host);}
        if (!redrawing) {defaultScopes.delete(parentNode);disposeDefault(content,remove,bulkRemovalRoot);}
      };
      return {update,destroy,[destroyWithRemovalRoot]: root=>destroy(false,root)};
    };
  } else if ((node.type !== 'input' && Array.isArray(spec.children ?? []))) {slots.default = ({parent,before})=>{anchor = el.ownerDocument.createComment('group fields');insertNode(Dom,parent,anchor,before);return (remove = true)=>{if (remove) {removeNode(Dom,anchor);}};};} else {for (const name of Object.keys(currentSlots)) {slots[name] = renderSlot(name);}}
  const redraw = next=>{
    if (dead) {return;}
    const nextSchema = schemaFor(node,next.sectionsSchema);
    if (next.library === field.spec.library && renderer?.setSchema(nextSchema)) {return;}
    for (const child of children.values()) {removeNode(Dom,child.el);} for (const content of defaultScopes.values()) {removeNode(Dom,content.host);}
    redrawing = true;try {renderer?.destroy();} finally {redrawing = false;}anchor = undefined;
    renderer = renderSections({Dom,host: el,schema: nextSchema,context: node.context,metrics: view[diagnostics],configScope: view._configScopes.get(node),domRoot: node.props.__root,parentNode: view._schemaParent ? node : undefined,components: resolveComponentLibrary(node,view.components,next.library),slots});
    for (const [parent,content] of defaultScopes) {if (!content.active) {defaultScopes.delete(parent);disposeDefault(content,true);removeNode(Dom,content.host);}}
    if (anchor && !next[schemaChildScope]) {reconcile(view,node,children,next.children ?? [],anchor,initial ?? {});}
    present?.(el);
  };
  let schemaQueued = false;
  const notifyMounted = ()=>{
    if (dead) {return;}
    if (el.isConnected) {node.emit('mounted');} else {view._pendingFieldMounts.add(notifyMounted);}
  };
  const field = {el,node,spec,children,get childAnchor() {return anchor;},setChildren(specs) {validateFields(specs,view.definitions);reconcile(view,node,children,specs,anchor,node.value ?? {});},refreshSlotScopes() {if (!dead) {for (const slot of slotControllers) {slot.refreshScope();}}},refresh() {if (dead) {return;}node.context.refreshClasses();renderer.refresh();for (const slot of slotControllers) {slot.refresh();} for (const child of children.values()) {child.refresh();}},update(next) {
    const previous = field.spec, partial = ownerEl !== undefined;
    currentLibrary = next.library;
    if (next.config !== previous.config) {
      for (const [key,value] of changedEntries(next.config ?? {},partial ? previous.config ?? {} : undefined)) {node.config[key] = value;}
    }
    const normalized = nativeProps(next,node.props.definition);
    const before = partial ? nativeProps(previous,node.props.definition) : undefined;
    const {props,attrs} = normalized;
    if (next !== previous) {
      const definitions = node.props.definition.props ?? [],keys = Array.isArray(definitions) ? definitions : Object.keys(definitions);
      const changedAttrs = changedEntries(attrs,before?.attrs);
      for (const [key,value] of changedAttrs) {
        if (keys.includes(key) && key !== 'validationVisibility') {node.props[key] = value;}
      }
      // Read attrs after prop hooks have run and remove only declaration-owned entries.
      const currentAttrs = node.props.attrs, nextAttrs = {...currentAttrs};
      for (const [key,value] of changedAttrs) {if (!keys.includes(key)) {nextAttrs[key] = value;}}
      const attrKeys = Object.keys(attrs).filter(key=>!keys.includes(key));
      for (const key of declaredAttrKeys) {
        if (!attrKeys.includes(key) && (!before || eq(currentAttrs[key],before.attrs[key]))) {delete nextAttrs[key];}
      }
      declaredAttrKeys = attrKeys;
      if (!eq(currentAttrs,nextAttrs)) {node.props.attrs = nextAttrs;}
      for (const [key,value] of changedEntries(props,before?.props)) {
        if (key !== 'name' && key !== 'type' && key !== 'definition' && key !== 'validationVisibility') {node.props[key] = value;}
      }
      for (const key of Object.keys(previous.classes ?? {})) {
        const prop = `_${key}Class`;
        if (!(key in (next.classes ?? {})) && (!before || eq(node.props[prop],before.props[prop]))) {node.props[prop] = undefined;}
      }
    }
    if (node.type !== 'input' && Array.isArray(next.children ?? [])) {
      if (anchor && !next[schemaChildScope] && (!partial || next === previous || next.children !== previous.children)) {
        reconcile(view,node,children,next.children ?? [],anchor,initial ?? {});
      }
    } else {
      if (next.children !== field.spec.children) {
        const nextSlots = next.children ?? {};
        for (const slot of slotControllers) {if (slot.name in nextSlots && nextSlots[slot.name] !== currentSlots[slot.name]) {slot.update(nextSlots[slot.name],next);}}
        for (const name of Object.keys(currentSlots)) {if (!Object.hasOwn(nextSlots,name)) {delete slots[name];}}
        for (const name of Object.keys(nextSlots)) {if (!Object.hasOwn(slots,name)) {slots[name] = renderSlot(name);}}
        currentSlots = nextSlots;node.context.slots = Object.fromEntries(Object.keys(currentSlots).map(name=>[name,true]));renderer.refresh();
      }
      if (node.props.type === 'checkbox') {
        for (const [key,fallback] of [['onValue',true],['offValue',false]]) {
          if (!before || !Object.is(attrs[key],before.attrs[key])) {node.props[key] = attrs[key] === undefined ? fallback : attrs[key];}
        }
      }
    }
    for (const key of ['label','help','disabled','validation']) {
      const value = props[key] ?? attrs[key] ?? undefined;
      const prior = before?.props[key] ?? before?.attrs[key] ?? undefined;
      if (!before || (!Object.is(value,prior) && !Object.hasOwn(props,key) && eq(node.props[key],prior))) {node.props[key] = value;}
    }
    const visibility = props.validationVisibility !== undefined ? props.validationVisibility : attrs.validationVisibility;
    if (!eq(visibility,declaredVisibility)) {
      if (visibility !== undefined) {node.props.validationVisibility = visibility;ownsVisibility = Object.hasOwn(node.props,'validationVisibility') && eq(node.props.validationVisibility,visibility);} else if (ownsVisibility && Object.hasOwn(node.props,'validationVisibility')) {
        // Clear only the prior declaration's value; Core deletion does not notify bindings.
        delete node.props.validationVisibility;
        const value = node.props.validationVisibility || (node.props.type === 'checkbox' ? 'dirty' : 'blur');
        node.emit('prop',{prop: 'validationVisibility',value});
        node.emit('prop:validationVisibility',value);
      }
      if (visibility === undefined) {ownsVisibility = false;}
      declaredVisibility = visibility;
    }
    if (next.sectionsSchema !== field.spec.sectionsSchema || next.library !== field.spec.library) {
      redraw(next);
    }
    // Core already received native field settings during construction. Apply the
    // separate declaration error source only when the author supplied/changed it.
    const previousErrors = partial ? (next === previous ? {} : previous) : undefined;
    applyErrorProps(node,next,previousErrors);
    field.spec = next;
    if (next.__schemaScope !== previous.__schemaScope || next.__schemaData !== previous.__schemaData) {for (const slot of slotControllers) {slot.setScope(next);}}
    if (next !== previous && isModeled(next) && !eq(modelValue(next),modelValue(previous)) && !eq(node.value,modelValue(next))) {node.input(cloneAny(modelValue(next)),false);}
  },disposeView(remove = true,bulkRemovalRoot) {if (dead) {return;}dead = true;view._pendingFieldMounts.delete(notifyMounted);node.off(inputReceipt);node.off(schemaReceipt);node.off(visibilityReceipt);renderer?.destroy(remove,bulkRemovalRoot);for (const content of defaultScopes.values()) {disposeDefault(content,remove,bulkRemovalRoot);}defaultScopes.clear();for (const slot of slotControllers) {slot.destroy(remove,bulkRemovalRoot);} for (const child of children.values()) {child.disposeView(remove,bulkRemovalRoot);} if (remove && !ownerEl) {removeNode(Dom,el);}},disposeNodes(parentFirst = false) {if (parentFirst) {node.destroy();} for (const child of children.values()) {child.disposeNodes(parentFirst);}children.clear();view._anonymousKeys.delete(node);if (!parentFirst) {node.destroy();}},destroy() {if (dead) {return;}field.disposeView();field.disposeNodes();}};
  const inputReceipt = node.on('modelUpdated',()=>{field.spec.onInputRaw?.(node.context?.value,node);field.spec.onInput?.(node.context?.value,node);if (isModeled(field.spec)) {const value = shallowClone(node.value);field.spec.onUpdateModelValue?.(value);field.spec['onUpdate:modelValue']?.(value);field.spec.onChange?.(value,node);}});
  const schemaReceipt = node.on('schema',event=>{if (event.origin !== node || dead || schemaQueued) {return;}schemaQueued = true;queueMicrotask(()=>{schemaQueued = false;if (!dead) {redraw(field.spec);}});});
  queueMicrotask(notifyMounted);
  try {spec.onNode?.(node);renderer = renderSections({Dom,host: el,schema: schemaFor(node,spec.sectionsSchema),context: node.context,metrics: view[diagnostics],configScope: view._configScopes.get(node),domRoot: node.props.__root,parentNode: view._schemaParent ? node : undefined,components: resolveComponentLibrary(node,view.components,spec.library),slots});field.update(spec);present?.(el);return field;} catch (error) {try {field.destroy();} catch { /* Preserve the construction error. */ } throw error;}
}

const generalProps = new Set([...runtimeProps,'label','help','disabled','validationVisibility','slots','definition','defaultValue','onUpdateModelValue','onChange','sync','dynamic','ignore','preserve']);
const isNodeProp = key=>generalProps.has(camel(key)) || /^preserve(-e|E)rrors/.test(key) || /^[a-z]+(?:-visibility|Visibility|-behavior|Behavior)$/.test(key) || /^[a-zA-Z_-]+(?:-class|Class)$/.test(key) || /^[a-zA-Z-]+(?:-icon|Icon)$/.test(key);
const presentationProps = new Set(['attrs', 'children', 'value', '__schemaScope', '__schemaData', 'library', schemaChildScope]);
function nativeProps(spec, suppliedDefinition) {
  const {attrs = {}} = spec;
  const direct = {};
  // Presentation/value metadata is consumed by the owner, never forwarded as attrs.
  for (const key of Reflect.ownKeys(spec)) {
    if (!presentationProps.has(key) && Object.prototype.propertyIsEnumerable.call(spec, key)) {
      Object.defineProperty(direct, key, {value: spec[key], enumerable: true, writable: true, configurable: true});
    }
  }
  const props = {...direct},domAttrs = {};
  for (const [section,value] of Object.entries(spec.classes ?? {})) {props[`_${section}Class`] = value;}
  const definition = suppliedDefinition ?? spec.definition ?? nativeInputs[camel(spec.type ?? 'text')] ?? {};
  const keys = Array.isArray(definition.props) ? definition.props : Object.keys(definition.props ?? {});
  for (const [key,value] of Object.entries(direct)) {if (!isNodeProp(key)) {domAttrs[key] = value;delete props[key];}}
  for (const [key,value] of Object.entries(attrs)) {
    const name = camel(key);
    if (isNodeProp(name)) {if (!Object.hasOwn(props,name)) {props[name] = value;}} else {const attr = keys.includes(name) ? name : key;if (!Object.hasOwn(domAttrs,attr)) {domAttrs[attr] = value;}}
  }
  // Definition props enter via attrs so the installed official feature hooks
  // normalize them during addProps, exactly once on initial construction.
  for (const key of ['min','max','step','placeholder','autocomplete','maxlength','minlength','pattern','readonly','rows','cols','multiple','accept','capture','size']) {if (Object.hasOwn(props,key) && !keys.includes(key)) {domAttrs[key] = props[key];delete props[key];}}
  for (const key of keys) {if (Object.hasOwn(props,key)) {domAttrs[key] = props[key];delete props[key];}}
  return {props,attrs: domAttrs};
}

function fieldConstruction(spec) {
  const option = key=>Object.hasOwn(spec,key) ? spec[key] : spec.attrs?.[key];
  return [
    spec.name,spec.type ?? 'text',spec.key,option('id'),Boolean(option('ignore')),option('definition'),
    spec.index,Boolean(spec.sync ?? spec.dynamic),spec.plugins,spec.onNode,spec.defaultValue,
  ];
}

export function patchFieldSpec(spec,patch) {
  const next = {...spec,...patch};
  const before = fieldConstruction(spec),after = fieldConstruction(next);
  if (before.some((value,index)=>!Object.is(value,after[index]))) {
    throw new TypeError('Replace the child View to change field identity or construction options');
  }
  if (Object.hasOwn(patch,'config')) {next.config = {...spec.config,...patch.config};}
  return next;
}

export function createFieldNode(view,parent,spec,initial,configScope = view._configScopes.get(parent),domRoot = view._schemaParent === parent ? view._domRoot : parent?.props.__root ?? view._domRoot) {
  const type = spec.type ?? 'text',value = Object.hasOwn(initial ?? {},spec.name) ? initial[spec.name] : (modelValue(spec) !== undefined ? cloneAny(modelValue(spec)) : cloneAny(spec.defaultValue));
  const completion = createInputCompletion(view._inputCompletionScope);
  const {children} = spec;const {props,attrs} = nativeProps(spec,(configScope?.definitions ?? view.definitions)[camel(type)]);
  if (props.definition) {props.definition = completion.definition(props.definition);}
  const scopedOptions = configScope?.options;
  if (props.validationVisibility === undefined) {delete props.validationVisibility;}
  if (attrs.validationVisibility === undefined) {delete attrs.validationVisibility;}
  const releaseName = !props.ignore && spec.name != null && view.claimFieldName?.(parent,String(spec.name));
  let node;
  try {
    node = createNode({parent: props.ignore ? null : parent,plugins: [completion.plugin,...(scopedOptions ? [...(view[diagnostics].enabled ? [view._countCore] : []),...(scopedOptions.plugins ?? [])] : view.plugins),...(spec.plugins ?? [])],index: spec.index,sync: !!(spec.sync ?? spec.dynamic),config: {...(scopedOptions ? scopedOptions.config : {...(view.config.rootConfig ? {rootConfig: view.config.rootConfig} : {}),...(props.ignore ? view.config : {})}),...spec.config},name: spec.name,value,props: {...props,type,attrs,__root: domRoot,id: props.id ?? `mnjs-formkit-${view.cid}-${++view._fieldId}`,__slots: Array.isArray(children) ? {default: ()=>[]} : Object.fromEntries(Object.keys(children ?? {}).map(name=>[name,name === 'default' ? ()=>[] : true]))}});
  } catch (error) {
    if (releaseName) {releaseName();}
    throw error;
  }
  if (releaseName) {node.on('destroyed',releaseName);}
  if (configScope) {view._configScopes.set(node,configScope);}
  return node;
}

function fieldIdentity(view,parent,spec,index) {
  if (spec.name !== undefined) {return spec.name;}
  let identities = view._anonymousKeys.get(parent);if (!identities) {identities = {positions: new Map(),keys: new Map()};view._anonymousKeys.set(parent,identities);}
  const keyed = spec.key !== undefined,keys = keyed ? identities.keys : identities.positions,key = keyed ? spec.key : index;
  if (!keys.has(key)) {keys.set(key,Symbol('anonymous field'));}
  return keys.get(key);
}
export function fieldEntries(view,parent,specs) {
  const entries = specs.map((spec,index)=>[fieldIdentity(view,parent,spec,index),spec]);
  if (new Set(entries.map(([key])=>key)).size !== entries.length) {throw new TypeError('Unique sibling field keys required');}
  return entries;
}
export function reconcile(view,parent,map,specs,anchor,initial,placeFirst) {
  const entries = fieldEntries(view,parent,specs);
  for (const [key,spec] of entries) {const existing = map.get(key);if (existing && (existing.node.props.type !== (spec.type ?? 'text') || !Object.is(existing.spec.key,spec.key))) {existing.destroy();map.delete(key);}}
  const names = new Set(entries.map(([key])=>key));
  for (const [name,field] of map) {if (!names.has(name)) {field.destroy();map.delete(name);}}
  for (const [key,spec] of entries) {
    let field = map.get(key);
    if (!field) {
      const node = view._initialNodes?.get(parent)?.get(key) ?? createFieldNode(view,parent,spec,initial);
      view._initialNodes?.get(parent)?.delete(key);
      const value = Object.hasOwn(initial ?? {},spec.name) ? initial[spec.name] : (modelValue(spec) !== undefined ? cloneAny(modelValue(spec)) : cloneAny(spec.defaultValue));
      field = createField(node,spec,view,value);map.set(key,field);
    } else {field.update(spec);}
  }
  const identities = view._anonymousKeys.get(parent);
  if (identities) {
    for (const cache of [identities.positions, identities.keys]) {
      for (const [key, identity] of cache) {
        if (!names.has(identity)) {
          cache.delete(key);
        }
      }
    }
  }
  // Layout outlets own fields already projected into another container.
  // Reconcile only this outlet's children and newly created detached fields.
  const elements = entries.map(([key])=>map.get(key).el).filter(element=>!element.parentNode || element.parentNode === anchor.parentNode);
  const active = anchor.getRootNode().activeElement ?? anchor.ownerDocument.activeElement;
  const pivot = elements.findIndex(element=>element.contains(active));
  if (placeFirst?.(elements,pivot)) {return;}
  const place = (first,last,cursor)=>{for (let i = last;i >= first;i--) {const element = elements[i];if (element.nextSibling !== cursor) {insertNode(view._formKitDom,anchor.parentNode,element,cursor);}cursor = element;}};
  // Moving a focused ancestor with insertBefore blurs it in real browsers.
  // Keep that retained subtree attached; move only its siblings around it.
  if (pivot < 0) {place(0,elements.length - 1,anchor);} else {place(pivot + 1,elements.length - 1,anchor);place(0,pivot - 1,elements[pivot]);}
}


export function createSchemaOwner(view,{host,props,context,parentNode,valuesRoot,configScope,domRoot,renderChildren,renderSlot,[authoredComponentSlots]: schemaSlots,hasChildren}) {
  const parent = parentNode ?? context.node ?? view.node;
  const Dom = view._formKitDom, anchor = host.ownerDocument.createComment('schema fields');insertNode(Dom,host,anchor);
  const scope = {node: parent,_formKitDom: Dom,fields: new Map(),[diagnostics]: view[diagnostics],_fieldAnchor: anchor,_schemaParent: parent,_schemaDataOnly: true,_schemaValuesRoot: valuesRoot,
    _domRoot: domRoot ?? parent.props.__root,_providerScope: configScope,_anonymousKeys: new WeakMap(),_fieldId: 0,
    definitions: view.definitions,plugins: view.plugins,config: view.config,claimFieldName: view.claimFieldName,_countCore: view._countCore,_inputCompletionScope: view._inputCompletionScope,_pendingFieldMounts: view._pendingFieldMounts,
    _configScopes: {get: node=>node === parent ? configScope : view._configScopes.get(node),set: (node,value)=>view._configScopes.set(node,value)},
    setFields(specs) {validateFields(specs,this.definitions);reconcile(this,parent,this.fields,specs,anchor,parent.value ?? {});}
  };
  let current,unsubscribe = ()=>{},removeDom = true,bulkRemovalRoot,dead = false,mounted = false,pending = false;
  const attached = ()=>{if (dead || !host.isConnected) {return;} if (!mounted) {mounted = true;current?.onMounted?.();}};
  const stopAttachment = view.onHostPlacement(attached);
  const dispose = () => {
    if (dead) {return;}
    dead = true;
    scope._ending = true;
    stopAttachment();
    unsubscribe();
    if (bulkRemovalRoot) {
      scope._layoutController?.[destroyWithRemovalRoot](bulkRemovalRoot);
    } else {
      scope._layoutController?.destroy();
    }
    for (const field of scope.fields.values()) {field.disposeView(removeDom, bulkRemovalRoot);}
    for (const field of scope.fields.values()) {field.disposeNodes();}
    scope.fields.clear();
    scope._anonymousKeys = new WeakMap();
    if (removeDom) {removeNode(Dom, anchor);}
  };
  const refresh = ()=>{if (!dead) {scope._layoutController?.updateData(current?.data ?? {});}};
  const changed = ()=>{if (dead || pending) {return;}pending = true;queueMicrotask(()=>{pending = false;refresh();});};
  const update = next=>{
    if (dead) {return;}
    const rebuild = !current || next.schema !== current.schema || next.memoKey !== current.memoKey || next.library !== current.library || next.slots !== current.slots;
    if (!current || next.data !== current.data) {unsubscribe();unsubscribe = subscribeReactiveStore(next.data,changed);}
    current = next;scope._schemaData = next.data ?? {};
    if (rebuild) {
      scope._layoutController?.destroy();scope.components = {...view.components,...next.library};
      scope._opaqueSchema = scope.components.FormKit !== view.components.FormKit;
      const slots = Object.fromEntries(Object.entries(next.slots ?? {}).map(([name,content])=>[name,typeof content === 'function' ? content : args=>renderSchemaSlot(scope,content,args,slots)]));
      for (const [name,content] of Object.entries(schemaSlots ?? {})) {
        if (content != null && !Object.hasOwn(slots,name)) {slots[name] = ({parent: slotParent,before})=>renderSlot(name,slotParent,before);}
      }
      if (hasChildren && !slots.default) {slots.default = ({parent: slotParent,before})=>renderChildren(slotParent,before);}
      createLayoutController({form: scope,schema: next.schema ?? [],data: scope._schemaData,components: scope.components,slots});
    } else {refresh();}
  };
  try {update(props);attached();queueMicrotask(attached);} catch (error) {dispose();throw error;}
  return {update,refresh,destroy(remove = true,root) {if (dead) {return;}removeDom = remove;bulkRemovalRoot = root ?? (remove ? host : undefined);dispose();}};
}

export function createFormComponents(context, overrides, publish) {
  const components = {...createFormKitStructuralComponents(context.onHostPlacement,args=>createSchemaOwner(context,args)),...createFormKitProviders(publish),...createFormKitHelpers({getDom: ()=>context._formKitDom,getNode: ()=>context.node,getComponents: ()=>context.components,getPlugins: ()=>context.plugins,removeDom: ()=>!context._ending,bulkRemovalRoot: ()=>context._ending ? context.el : undefined}),FormKit: ({host,props,context: localsContext,locals,schemaData,parentNode,configScope,domRoot,hasChildren,schemaChildren,[authoredComponentSlots]: schemaSlots,renderSlot})=>{
    const name = props.name;
    const legacySlots = schemaChildren && !Array.isArray(schemaChildren) && typeof schemaChildren === 'object' && !['$el','$cmp','$formkit','if','for'].some(key=>key in schemaChildren);
    const authoredSlots = Object.entries(schemaSlots ?? {}).filter(([,content])=>content != null);
    const namedSlots = authoredSlots.length ? {...(legacySlots ? schemaChildren : schemaChildren !== undefined ? {default: schemaChildren} : {}),...Object.fromEntries(authoredSlots)} : legacySlots ? schemaChildren : undefined;
    const spec = {...Object.fromEntries(Object.getOwnPropertyNames(props).map(key=>[key,props[key]])),name,__schemaScope: locals,__schemaData: schemaData,...(namedSlots || hasChildren ? {children: namedSlots ?? {default: []}} : {})};
    const parent = parentNode ?? localsContext.node ?? context.node;
    const node = createFieldNode(context,parent,spec,{},configScope,domRoot);
    const present = el=>{displayContents(context._formKitDom,el);for (const child of [...el.childNodes]) {insertNode(context._formKitDom,host.parentNode,child,host);}};
    const renderDefault = hasChildren && !namedSlots ? (target,before,data)=>renderSlot('default',target,before,data) : undefined;
    const field = createField(node,spec,context,undefined,renderDefault,present);
    try {insertNode(context._formKitDom,host,field.el);} catch (error) {
      // The schema renderer has not received the field owner yet.
      try {field.destroy();} catch { /* Preserve the placement error. */ }
      throw error;
    }

    return {update: next=>{field.update({...next,name,children: spec.children,__schemaScope: locals,__schemaData: schemaData});if (legacySlots && !authoredSlots.length) {field.refresh();}},...(authoredSlots.length ? {refresh: ()=>field.refreshSlotScopes()} : {}),destroy: (remove = true)=>{if (remove) {field.destroy();} else {field.disposeView(false);field.disposeNodes(true);}},[destroyWithRemovalRoot]: root=>{field.disposeView(false,root);field.disposeNodes(true);}};
  },...overrides};
  if (!Object.hasOwn(overrides ?? {},'FormKit')) {components.FormKit[nativeFormKitFactory] = true;}
  return components;
}

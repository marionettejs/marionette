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
  if (renderDefault) {
    slots.default = ({parent,before,locals})=>{
      const parentNode = locals?.node ?? node;let content = defaultScopes.get(parentNode);
      if (!content) {const host = Dom.createElement('span');displayContents(Dom,host);content = {host,dispose: renderDefault(host,null,{node: parentNode})};defaultScopes.set(parentNode,content);}
      content.active = true;insertNode(Dom,parent,content.host,before);let closed = false;
      const destroy = (remove = true,bulkRemovalRoot)=>{if (closed) {return;}closed = true;content.active = false;if (remove) {removeNode(Dom,content.host);} if (!redrawing) {defaultScopes.delete(parentNode);if (bulkRemovalRoot && content.dispose?.[destroyWithRemovalRoot]) {content.dispose[destroyWithRemovalRoot](bulkRemovalRoot);} else {content.dispose?.(remove);}}};
      destroy[destroyWithRemovalRoot] = root=>destroy(false,root);return destroy;
    };
  } else if ((node.type !== 'input' && Array.isArray(spec.children ?? []))) {slots.default = ({parent,before})=>{anchor = el.ownerDocument.createComment('group fields');insertNode(Dom,parent,anchor,before);return (remove = true)=>{if (remove) {removeNode(Dom,anchor);}};};} else {for (const name of Object.keys(currentSlots)) {slots[name] = renderSlot(name);}}
  const redraw = next=>{
    if (dead) {return;}
    const nextSchema = schemaFor(node,next.sectionsSchema);
    if (next.library === field.spec.library && renderer?.setSchema(nextSchema)) {return;}
    for (const child of children.values()) {removeNode(Dom,child.el);} for (const content of defaultScopes.values()) {removeNode(Dom,content.host);}
    redrawing = true;try {renderer?.destroy();} finally {redrawing = false;}anchor = undefined;
    renderer = renderSections({Dom,host: el,schema: nextSchema,context: node.context,metrics: view[diagnostics],configScope: view._configScopes.get(node),domRoot: node.props.__root,parentNode: view._schemaParent ? node : undefined,components: resolveComponentLibrary(node,view.components,next.library),slots});
    for (const [parent,content] of defaultScopes) {if (!content.active) {defaultScopes.delete(parent);content.dispose?.();removeNode(Dom,content.host);}}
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
  },disposeView(remove = true,bulkRemovalRoot) {if (dead) {return;}dead = true;view._pendingFieldMounts.delete(notifyMounted);node.off(inputReceipt);node.off(schemaReceipt);node.off(visibilityReceipt);renderer?.destroy(remove,bulkRemovalRoot);for (const content of defaultScopes.values()) {content.dispose?.(remove);}defaultScopes.clear();for (const slot of slotControllers) {slot.destroy(remove,bulkRemovalRoot);} for (const child of children.values()) {child.disposeView(remove,bulkRemovalRoot);} if (remove && !ownerEl) {removeNode(Dom,el);}},disposeNodes(parentFirst = false) {if (parentFirst) {node.destroy();} for (const child of children.values()) {child.disposeNodes(parentFirst);}children.clear();view._anonymousKeys.delete(node);if (!parentFirst) {node.destroy();}},destroy() {if (dead) {return;}field.disposeView();field.disposeNodes();}};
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


export function createSchemaOwner(view,{host,props,context,parentNode,configScope,domRoot,renderChildren,renderSlot,[a…2469 tokens truncated…. */
export interface FieldSpec {
  name?: string | number;
  key?: unknown;
  type?: string;
  value?: unknown;
  modelValue?: unknown;
  defaultValue?: unknown;
  label?: string;
  help?: string;
  disabled?: boolean | string;
  validation?: string | readonly unknown[];
  validationVisibility?: string;
  validationLabel?: string | ((node: FormKitNode) => string);
  validationRules?: Record<string, FormKitValidationRule>;
  validationMessages?: FormKitValidationMessages;
  attrs?: Record<string, unknown>;
  classes?: SectionClasses;
  config?: Partial<FormKitConfig>;
  plugins?: readonly FormKitPlugin[];
  definition?: FormKitTypeDefinition;
  library?: ComponentLibrary;
  sectionsSchema?: FormKitSectionsSchema;
  errors?: readonly string[];
  inputErrors?: Record<string, string | readonly string[]>;
  children?: readonly FieldSpec[] | Record<string, Schema>;
  onNode?(node: FormKitNode): void;
  onInput?(value: unknown, node: FormKitNode): void;
  onInputRaw?(value: unknown, node: FormKitNode): void;
  onChange?(value: unknown, node: FormKitNode): void;
  onUpdateModelValue?(value: unknown): void;
  'onUpdate:modelValue'?(value: unknown): void;
  [prop: string]: unknown;
}
export interface FormKitConfigOptions {
  inputs?: Record<string, FormKitTypeDefinition>;
  plugins?: readonly FormKitPlugin[];
  config?: Partial<FormKitConfig>;
  locale?: string;
  classes?: SectionClasses;
  rules?: Record<string, FormKitValidationRule>;
  locales?: FormKitLocaleRegistry;
  messages?: Record<string, Partial<FormKitLocale>>;
  theme?: string;
  icons?: Record<string, string | undefined>;
  iconLoader?: IconLoader;
  iconLoaderUrl?: IconLoaderUrl;
}
export interface FormProps {
  id?: string;
  name?: string;
  attrs?: Record<string, unknown>;
  actions?: boolean;
  disabled?: boolean;
  submitLabel?: string;
  incompleteMessage?: string | false;
  library?: ComponentLibrary;
  sectionsSchema?: FormKitSectionsSchema;
  [prop: string]: unknown;
}
export interface Declaration {
  fields?: readonly FieldSpec[];
  schema?: Schema;
}
export interface FormOptions<Values extends object = FormValues> extends FormKitConfigOptions {
  values?: Partial<Values>;
  components?: ComponentLibrary;
  data?: Record<string, unknown>;
  slots?: RootSlots;
  schemaSlots?: Record<string, Slot>;
  formProps?: FormProps;
  sectionsSchema?: FormKitSectionsSchema;
  defaultConfig?: boolean;
  onSubmit?(values: Values, node: FormKitNode): unknown | PromiseLike<unknown>;
  onSubmitInvalid?(node: FormKitNode): void;
  onSubmitRaw?(event: Event | undefined, node: FormKitNode): void;
}
export type FormKitViewOptions<Values extends object = FormValues> =
  ViewConfiguration & FormOptions<Values> & Declaration;
export type MountOptions<Values extends object = FormValues> =
  FormOptions<Values> & Declaration & { host: Element | string };
export interface FormState {
  submitted: boolean;
  submitting: boolean;
  valid: boolean;
  errors: string[];
}
/** Origin established by an explicit adapter operation; other origins remain unknown. */
export type FieldCommitSource = 'programmatic' | 'reset' | 'unknown';
/** Detached commit-time data. node is an identity handle, not a captured live value. */
export interface FieldCommitFact {
  readonly node: FormKitNode;
  readonly generation: symbol;
  readonly path: readonly (string | number)[];
  readonly value: unknown;
  readonly previous: unknown;
  readonly changed: boolean;
  readonly source: FieldCommitSource;
}
export type FieldCommitObserver = (this: void, fact: FieldCommitFact) => void;
export interface ValueProjectionOptions<Values extends object = FormValues> {
  /** Read the latest application projection, including any explicit pending-intent policy. */
  read(): Partial<Values>;
  source?: string;
  /** false replaces supplied top-level branches instead of recursively merging. */
  merge?: boolean;
  /** Reports once per failed operation, including fire-and-forget requests. */
  onError?: (this: void, error: unknown) => void;
}
export interface ValueProjection {
  /** Coalesces current requests and reads after the pending-edit fence. Handle rejection explicitly. */
  request(): Promise<void>;
  /** Requests a fresh current projection; a previous failure does not poison retry. */
  flush(): Promise<void>;
  dispose(): void;
  readonly disposed: boolean;
}
export interface PendingEditsOptions { signal?: AbortSignal }
export interface ChangeInfo { source: string }
export interface SetValuesOptions {
  source?: string;
  notify?: boolean;
  /** false replaces supplied top-level branches; omitted fields in retained records become empty. */
  merge?: boolean;
}
export interface FormKitViewMembers<Values extends object = FormValues> {
  preinitialize(options?: FormKitViewOptions<Values>): void;
  render(): this;
  readonly node: FormKitNode;
  readonly config: FormKitConfig;
  readonly components: ComponentLibrary;
  readonly formMessages: HTMLElement | null;
  createValueProjection(options: ValueProjectionOptions<Values>): ValueProjection;
  observeFieldCommits(callback: FieldCommitObserver): () => void;
  whenPendingEditsSettled(options?: PendingEditsOptions): Promise<void>;
  getValues(): Values;
  getFormState(): FormState;
  setValues(values: Partial<Values>, options?: SetValuesOptions): FormKitViewInstance<Values>;
  setErrors(errors?: ErrorMessages, fieldErrors?: ErrorMessages): void;
  setFields(fields: readonly FieldSpec[]): void;
  setSchema(schema: Schema | undefined): FormKitViewInstance<Values> | undefined;
  updateData(data?: Record<string, unknown>): FormKitViewInstance<Values> | undefined;
  setSlots(slots?: RootSlots): FormKitViewInstance<Values> | undefined;
  setSectionsSchema(sections?: FormKitSectionsSchema): FormKitViewInstance<Values> | undefined;
  resetForm(): void;
  submit(): Promise<unknown> | undefined;
  onFormChange?(values: Values, state: FormState, info: ChangeInfo): void;
  onFormState?(state: FormState): void;
}
/** The instance class keeps native subclass lifecycle methods as methods. */
declare class NativeFormKitView<Values extends object = FormValues> {
  constructor(options?: FormKitViewOptions<Values>);
  preinitialize(options?: FormKitViewOptions<Values>): void;
  render(): this;
}
declare interface NativeFormKitView<Values extends object = FormValues> extends
  Omit<ViewInstance<FormKitViewOptions<Values>>, keyof FormKitViewMembers<Values>>,
  FormKitViewMembers<Values> {}
export type FormKitViewInstance<Values extends object = FormValues> = NativeFormKitView<Values>;
type FormKitViewStatics = Omit<Pick<
  ViewConstructor<FormKitViewMembers, [options?: FormKitViewOptions]>,
  keyof ViewConstructor<FormKitViewMembers, [options?: FormKitViewOptions]>
>, 'prototype'>;
export type FormKitViewConstructor = typeof NativeFormKitView & FormKitViewStatics & {
  (this: object, options?: FormKitViewOptions): void;
};
/** A normal Marionette View. Its Region owns attachment and destruction. */
export declare const FormKitView: FormKitViewConstructor;
export interface MountedForm<Values extends object = FormValues> {
  readonly form: FormKitViewInstance<Values>;
  readonly node: FormKitNode;
  setFields(fields: readonly FieldSpec[]): void;
  setSchema(schema: Schema | undefined): FormKitViewInstance<Values> | undefined;
  updateData(data?: Record<string, unknown>): FormKitViewInstance<Values> | undefined;
  setSlots(slots?: RootSlots): FormKitViewInstance<Values> | undefined;
  setSectionsSchema(sections?: FormKitSectionsSchema): FormKitViewInstance<Values> | undefined;
  createValueProjection(options: ValueProjectionOptions<Values>): ValueProjection;
  observeFieldCommits(callback: FieldCommitObserver): () => void;
  whenPendingEditsSettled(options?: PendingEditsOptions): Promise<void>;
  getValues(): Values;
  getFormState(): FormState;
  setValues(values: Partial<Values>, options?: SetValuesOptions): FormKitViewInstance<Values>;
  setErrors(errors?: ErrorMessages, fieldErrors?: ErrorMessages): void;
  clearErrors(): ReturnType<FormKitNode['clearErrors']>;
  reset(): void;
  submit(): Promise<unknown> | undefined;
  destroy(): void;
}
/** Creates and owns a Region; call destroy() when the mounted form is no longer needed. */
export declare function mount<Values extends object = FormValues>(options: MountOptions<Values>): MountedForm<Values>;
export declare function defaultConfig(options?: FormKitConfigOptions): FormKitConfigOptions & {
  inputs: Record<string, FormKitTypeDefinition>;
  plugins: FormKitPlugin[];
  config: Partial<FormKitConfig>;
};
/** Adapter binding plugin for explicitly configured raw pipelines. */
export declare const bindings: FormKitPlugin;
export interface FormKitScope {
  options: FormKitConfigOptions;
  rootConfig: FormKitRootConfig;
  defaultConfig: boolean;
}
export type ConfigSource = FormKitConfigOptions | (() => FormKitConfigOptions);
export interface FormKitScopeSettings {
  config?: ConfigSource;
  configFile?: string | URL;
  defaultConfig?: boolean;
}
/** Prepare configuration that one or more FormKit Views can share. */
export declare function prepareFormKitScope(
  settings?: FormKitScopeSettings,
  context?: { signal?: AbortSignal }
): Promise<FormKitScope>;
/** Construct View options from an existing scope without taking ownership of it. */
export declare function formOptionsForScope<Values extends object = FormValues>(
  scope: FormKitScope, form?: FormKitViewOptions<Values>
): FormKitViewOptions<Values>;

/** Local candidate contract for an ordinary Marionette-owned form. */
export interface NativeContainerOptions<Value> {
  /** Defaults to the lifetime of the parent scope. */
  owner?: ViewInstance;
  defaultValue?: Value;
  preserve?: boolean;
}
export interface NativeFormScope {
  readonly node: FormKitNode;
  group(name: string, options?: NativeContainerOptions<FormValues> & { ignore?: boolean }): NativeFormScope;
  list(name: string, options?: NativeContainerOptions<unknown[]>): NativeFormList;
  /** Create a child View; its Core field joins the form on first render. */
  field(spec: FieldSpec): NativeFieldView;
  schema(fragment: Schema, options?: {
    data?: Record<string, unknown>;
    views?: Record<string, ViewConstructor>;
  }): ViewInstance & { updateData(data: Record<string, unknown>): ViewInstance };
}
export type NativeFieldView = ViewInstance & {
  /** Patch the same input; omitted options are unchanged. Replace the child to change identity or setup. */
  updateField(patch: FieldSpec): NativeFieldView;
};
export interface NativeFormList {
  readonly node: FormKitNode;
  row(owner: ViewInstance, key?: string | number, options?: {
    defaultValue?: FormValues;
    index?: number;
    preserve?: boolean;
  }): NativeFormScope;
  /** Use source collection order for the payload, independent of presentation sorting/filtering. */
  follow(collectionView: CollectionViewInstance): void;
}
export interface NativeForm<Values extends object = FormValues> extends NativeFormScope {
  getValues(): Values;
  getFormState(): FormState;
  setValues(values: Partial<Values>, options?: SetValuesOptions): void;
  setErrors(errors?: ErrorMessages, fieldErrors?: ErrorMessages): void;
  observeFieldCommits(observer: FieldCommitObserver): () => void;
  whenPendingEditsSettled(options?: PendingEditsOptions): Promise<void>;
  createValueProjection(options: ValueProjectionOptions<Values>): ValueProjection;
  /** Run stock FormKit submit phases; customize them with callbacks and submit hooks. */
  submit(event: Event): Promise<void>;
}
export type NativeFormOptions<Values extends object> = FormKitConfigOptions &
  Pick<FormOptions<Values>, 'values' | 'onSubmit' | 'onSubmitInvalid' | 'onSubmitRaw' | 'defaultConfig' | 'formProps'> &
  { domRoot?: Document | ShadowRoot; runtime?: Pick<ReturnType<typeof createMarionette>, 'View' | 'MnObject'> };
export declare function attachFormKit<Values extends object = FormValues>(
  view: ViewInstance, options?: NativeFormOptions<Values>
): NativeForm<Values>;

// FormKit section-schema DOM interpreter.
// Expression/provider pattern follows FormKit React 2.5 (MIT: LICENSE.formkit).
import { View } from 'marionette';
import { containsOutletTarget, insertNode, removeNode, displayContents, applyStyle } from '../utils/dom-operations.mjs';
import { formKitScope, formKitDomRoot, formKitParent } from '../runtime/provider-scope.mjs';
import { compile, isConditional, isNode } from '@formkit/core';
import { createSchemaRegistry, createSchemaDependencies } from './schema-registry.mjs';
import { isSchemaPojo,isClassReset,schemaIteration,schemaValueKeys } from './schema-value.mjs';
import { subscribeReactiveStore } from '../runtime/upstream-bindings.mjs';
import { hasScopeProperty, assignScopeProperties } from '../utils/scope-properties.mjs';

// Schema producers (including Pro) can expose non-enumerable getters.
// Only project the schema node when removing control keys; spreading it loses
// those getters and can eagerly evaluate children before their row scope exists.
const sectionSource = Symbol('sectionSource');
export const destroyWithRemovalRoot = Symbol('destroy with removal root');
export const authoredComponentSlots = Symbol('authored component slots');
export const hostedViewFactories = new WeakSet();
const disposeNothing = ()=>{};
const helpSlot = '$slots.help';
const helpTags = new Set(['div','p','span','small']);
const ownValue = (object,key)=>Object.getOwnPropertyDescriptor(object,key)?.value;
const isHelpOutlet = entry=>ownValue(entry,'if') === helpSlot && ownValue(entry,'then') === helpSlot;
function isPlainHelp(entry) {
  if (!isSchemaPojo(entry) || !helpTags.has(ownValue(entry,'$el')) || ownValue(entry,'if') !== '$help' ||
      ['$cmp','$formkit','for','then','else'].some(key=>key in entry)) {return false;}
  const children = ownValue(entry,'children'), meta = ownValue(entry,'meta');
  return isSchemaPojo(meta) && ownValue(meta,'section') === 'help' && Array.isArray(children) && children.length === 1 && ownValue(children,0) === '$help';
}
export function projectSchema(entry,omit = [],overrides = {}) {
  const descriptors = Object.getOwnPropertyDescriptors(entry);
  for (const key of omit) {delete descriptors[key];}
  for (const [key,value] of Object.entries(overrides)) {descriptors[key] = {value,enumerable: true,writable: true,configurable: true};}
  descriptors[sectionSource] = {value: entry[sectionSource] ?? entry,configurable: true};
  return Object.create(Object.getPrototypeOf(entry),descriptors);
}

// Context bags mutate in place upstream; compare their enumerable entries,
// not just bag identity. No cloning of aggregate form values occurs here.
const snapshotEntries = currentValue=>currentValue && typeof currentValue === 'object' ? Object.entries(currentValue) : currentValue;
const equalSnapshots = (a,b)=>Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every(([k,v],i)=>k === b[i][0] && Object.is(v,b[i][1])) : Object.is(a,b);
// Hosted prop data can mutate in place. Class instances and explicitly opaque
// FormKit objects are references the View is responsible for observing.
function isHostedData(value) {
  if (Array.isArray(value)) {return true;}
  if (value === null || typeof value !== 'object') {return false;}
  const prototype = Object.getPrototypeOf(value);
  return (prototype === null || Object.getPrototypeOf(prototype) === null) && !isNode(value) && value.__POJO__ !== false;
}
const hostedAggregate = Symbol('hosted aggregate'),hostedReference = Symbol('hosted reference');
// A flat structural snapshot preserves graph shape without cloning prop
// objects, invoking their constructors or walking opaque instance state.
function walkHostedEntries(value,write,rootKeys) {
  const seen = new Map();
  function append(object,keys) {
    const reference = seen.get(object);
    if (reference !== undefined) {return write(hostedReference) && write(reference);}
    seen.set(object,seen.size);
    const entries = keys ? undefined : Object.entries(object);
    if (!write(hostedAggregate) || !write(Array.isArray(object) ? object.length : Object.getPrototypeOf(object)) || !write(keys ? keys.length : entries.length)) {return false;}
    if (keys) {
      // Top-level prop names are unordered; nested enumeration is observable.
      for (const key of keys) {
        if (!Object.hasOwn(object,key) || !write(key)) {return false;}
        const part = object[key];
        if (!(isHostedData(part) ? append(part) : write(part))) {return false;}
      }
    } else {
      for (const [key,part] of entries) {
        if (!write(key) || !(isHostedData(part) ? append(part) : write(part))) {return false;}
      }
    }
    return true;
  }
  return append(value,rootKeys);
}
function snapshotHostedEntries(value,keys) {
  if (!keys && !isHostedData(value)) {return value;}
  // Equal replacement data must update binding caches without remounting.
  const snapshot = keys ? [] : [value];
  walkHostedEntries(value,part=>{snapshot.push(part);return true;},keys);return snapshot;
}
const equalHostedPropSnapshots = (a,b)=>Array.isArray(a) && Array.isArray(b) ?
  a.length === b.length && a.every((part,i)=>Object.is(part,b[i])) : Object.is(a,b);
function equalHostedProps(props,snapshot,keys) {
  if (Object.keys(props).length !== keys.length) {return false;}
  let index = 0;
  return walkHostedEntries(props,part=>Object.is(part,snapshot[index++]),keys) && index === snapshot.length;
}

const sectionProgramLimit = 64;
function sectionProgram(programs,source) {
  let plan = programs.get(source);
  if (!plan) {
    const evaluate = compile(source);
    let requirements;
    evaluate.provide(tokens=>{requirements = tokens;return {};});
    plan = {evaluate,requirements};
    if (programs.size === sectionProgramLimit) {programs.delete(programs.keys().next().value);}
    programs.set(source,plan);
  }
  return plan;
}

export function renderSections({host,Dom = View.prototype.Dom,schema,context,metrics,programs,slots = {},data = {},components = {},configScope,domRoot,parentNode,allowRawHtml = true}) {
  let dead = false,removeDom = true,removedSubtree;const effects = new Set(),elements = new Set(),schemaCells = new WeakMap();
  const cellFor = entry=>{const source = entry[sectionSource] ?? entry;let cell = schemaCells.get(source);if (!cell) {cell = {current: source};schemaCells.set(source,cell);} return cell;};
  const helpOutlets = new WeakMap();
  const iterationScope = Symbol('iteration scope'), scopedEffects = Symbol('outlet effects'),methodBindings = new WeakMap();
  let primitiveMethodBindings;
  const registry = createSchemaRegistry(()=>{if (!dead) {for (const effect of [...effects]) {if (effects.has(effect)) {effect(true);}}}});
  function registerEffect(effect,locals,owner) {
    const outlets = locals[scopedEffects];
    effects.add(effect);for (let outlet = outlets;outlet;outlet = outlet.parent) {outlet.effects.add(effect);}
    owner.add(()=>{effects.delete(effect);for (let outlet = outlets;outlet;outlet = outlet.parent) {outlet.effects.delete(effect);}});
  }
  const metric = key=>{if (metrics?.enabled) {metrics[key] = (metrics[key] ?? 0) + 1;}};
  function scope() {
    let disposers;
    return {
      add(fn) {(disposers ??= []).push(fn);},
      destroy() {
        const pending = disposers;disposers = undefined;
        for (let i = (pending?.length ?? 0) - 1; i >= 0; i--) {
          const fn = pending[i];fn();
        }
      },
    };
  }
  const root = scope();
  function read(path,locals) {
    if (path === 'get') {return registry.get;}
    let object = locals,owner;const parts = path.split('.');
    if (!hasScopeProperty(locals,parts[0])) {object = hasScopeProperty(data,parts[0]) ? data : context;}
    if (!hasScopeProperty(object,parts[0])) {return undefined;}
    for (const part of parts) {if (object == null) {return undefined;}owner = object;object = object[part];}
    if (typeof object !== 'function') {return object;}
    // Keep callback identity without retaining removed row objects or functions.
    const weakReceiver = typeof owner === 'function' || (owner !== null && typeof owner === 'object');
    if (!weakReceiver) {
      // One current receiver per lexical path; editing a string cannot retain
      // every primitive value previously shown by this renderer.
      primitiveMethodBindings ??= new WeakMap();
      let paths = primitiveMethodBindings.get(locals);
      if (!paths) {paths = new Map();primitiveMethodBindings.set(locals,paths);}
      const previous = paths.get(path);
      if (previous && Object.is(previous.receiver,owner) && previous.method === object) {return previous.bound;}
      const bound = object.bind(owner);paths.set(path,{receiver: owner,method: object,bound});return bound;
    }
    let receivers = methodBindings.get(object);if (!receivers) {receivers = new WeakMap();methodBindings.set(object,receivers);}
    if (!receivers.has(owner)) {receivers.set(owner,object.bind(owner));}
    return receivers.get(owner);
  }
  function binding(value,locals,owner,apply,always = false,condition = false,hosted = false) {
    if (condition && typeof value === 'string' && !value.startsWith('$')) {value = '$: ' + value;}
    if (typeof value !== 'string' || value.length < 2 || !value.startsWith('$')) {apply(value);return;}
    const snapshot = hosted ? snapshotHostedEntries : snapshotEntries,equal = hosted ? equalHostedPropSnapshots : equalSnapshots;
    let tokens = [],last = [],initialized = false;
    const dependencies = createSchemaDependencies();
    owner.add(() => dependencies.destroy());
    // A plain name/path uses the same scoped lookup as the compiler's single token.
    const plainPath = /^\$(?!(?:get|slots|attrs|reset|node)(?:\.|$))[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*$/.test(value) ? value.slice(1) : undefined;
    let fn;
    if (plainPath) {
      tokens = [plainPath];fn = ()=>read(plainPath,locals);
    } else {
      const provide = required=>{tokens = required;return Object.fromEntries(required.map(token=>[token,()=>read(token,locals)]));};
      // Core's call/tail compiler can retain user results and a mutable provider.
      // Share only plans without parentheses, never the token bag for a binding.
      if (programs && !value.includes('(')) {
        const {evaluate,requirements} = sectionProgram(programs,value), localTokens = provide(requirements);
        fn = ()=>evaluate(localTokens);
      } else {
        // Tail calls request extra tokens at evaluation time. Keep those reads
        // separate from the expression's original invalidation requirements.
        const evaluate = compile(value), provider = required=>Object.fromEntries(required.map(token=>[token,()=>read(token,locals)]));
        evaluate.provide(required=>{tokens = required;return provider(required);});
        fn = evaluate.provide(provider);
      }
    }
    const effect = (force = false)=>{
      if (dead) {return;} const next = tokens.map(token=>{metric('tokenChecks');return snapshot(read(token,locals));});
      if (dead) {return;}
      if (!always && !force && initialized && next.every((v,i)=>typeof v !== 'function' && equal(v,last[i]))) {return;}last = next;initialized = true;metric('expressionEvaluations');apply(dependencies.run(fn));
    };
    registerEffect(effect,locals,owner);effect(true);
  }
  // Recursively resolve schema attributes, including conditional objects and
  // expression-bearing style/props bags. Keep subscriptions in the owning scope.
  function valueBinding(value,locals,owner,apply,key = '',deep = false,arrayBag = false,hosted = false) {
    if (isSchemaPojo(value) && isConditional(value)) {
      let branch = scope();owner.add(()=>branch.destroy());
      binding(value.if,locals,owner,test=>{branch.destroy();branch = scope();valueBinding(test ? value.then : value.else,locals,branch,apply,key,false,true,hosted);},false,true);
    } else if (isSchemaPojo(value) || ((deep || arrayBag) && Array.isArray(value))) {
      const array = Array.isArray(value),result = Object.create(null);let ready = false;
      const snapshot = ()=>array ? Object.assign(new Array(value.length),result) : {...result};
      const setProperty = name => next => {result[name] = next;if (ready) {apply(snapshot());}};
      for (const {source,key: name,raw,deep: nested} of schemaValueKeys(value,deep)) {
        if (raw) {result[name] = value[source];continue;}valueBinding(value[source],locals,owner,setProperty(name),name,nested,false,hosted);
      }
      ready = true;apply(snapshot());
    } else if (isClassReset(value,key)) {apply(value);} else {binding(value,locals,owner,apply,['value','checked','selected'].includes(key),false,hosted);}
  }
  function bindExplicitAttributes(bag,locals,owner,setProperty) {
    for (const {source,key,raw,deep} of schemaValueKeys(bag)) {
      const apply = setProperty(key);
      if (raw) {apply(bag[source]);} else {valueBinding(bag[source],locals,owner,apply,key,deep);}
    }
  }
  function createRange(parent,before) {
    const start = parent.ownerDocument.createComment('section'),end = parent.ownerDocument.createComment('/section');
    insertNode(Dom,parent,start,before);insertNode(Dom,parent,end,before);
    return {start,end,clear() {if (removeDom) {removeNode(Dom,start);removeNode(Dom,end);}}};
  }
  function range(parent,before,owner) {const bounds = createRange(parent,before);owner.add(bounds.clear);return bounds;}
  function insertionPoint(parent,before,owner) {
    const end = parent.ownerDocument.createComment('/section');
    insertNode(Dom,parent,end,before);
    owner.add(()=>{if (removeDom) {removeNode(Dom,end);}});
    return end;
  }
  function destroyOwned(owner,callback) {
    if (removedSubtree && owner[destroyWithRemovalRoot]) {owner[destroyWithRemovalRoot](removedSubtree);} else {callback?.call(typeof owner === 'function' ? undefined : owner,removeDom);}
  }
  function draw(entry,parent,before,locals,owner,childProps,borrowedEnd) {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {const current = cellFor(entry).current;if (current !== (entry[sectionSource] ?? entry)) {entry = projectSchema(entry,[],{attrs: current.attrs,bind: current.bind});}}
    if (entry == null || entry === false) {return;}
    if (Array.isArray(entry)) {for (const child of entry) {draw(child,parent,before,locals,owner,childProps);} return;}
    if (typeof entry === 'string' && entry.startsWith('$slots.') && Object.hasOwn(slots,entry.slice(7))) {
      const args = {parent,before,context,locals,parentNode: locals[formKitParent] ?? parentNode ?? read('node',locals),configScope: locals[formKitScope] ?? configScope,domRoot: locals[formKitDomRoot] ?? domRoot},slot = slots[entry.slice(7)](args);
      if (typeof slot === 'function') {owner.add(()=>destroyOwned(slot,slot));} else if (slot) {if (typeof slot.update === 'function') {const effect = ()=>slot.update(args);registerEffect(effect,locals,owner);}owner.add(()=>destroyOwned(slot,slot.destroy));} return;
    }
    if (typeof entry !== 'object') {const text = parent.ownerDocument.createTextNode('');insertNode(Dom,parent,text,before);owner.add(()=>{if (removeDom) {removeNode(Dom,text);}});binding(entry,locals,owner,value=>{const next = value == null ? '' : String(value);if (text.data !== next) {text.data = next;metric('domWrites');}});return;}
    if (Object.hasOwn(entry,'$formkit')) {
      // Match upstream sugar while preserving lazy/non-enumerable node fields.
      const props = projectSchema(entry,['$formkit','for','if','children','bind'],{type: entry.$formkit});
      entry = projectSchema(entry,Object.getOwnPropertyNames(entry).filter(key=>!['for','if','children','bind'].includes(key)),{$cmp: 'FormKit',props});
    }
    if (entry.for) {
      const [name,keyOrSource,third] = entry.for,source = entry.for.length === 3 ? third : keyOrSource,keyName = entry.for.length === 3 ? keyOrSource : null;
      const end = insertionPoint(parent,before,owner),rows = new Map();
      owner.add(()=>{for (const row of rows.values()) {row.owner.destroy();}rows.clear();});
      const keySchema = entry.attrs?.key ?? entry.props?.key;
      const keyValue = typeof keySchema === 'string' && keySchema.startsWith('$') ?
        compile(keySchema).provide(tokens=>Object.fromEntries(tokens.map(token=>[token,()=>read(token,keyLocals)]))) :
        ()=>keySchema;
      let keyLocals;
      const keyDependencies = createSchemaDependencies();
      owner.add(() => keyDependencies.destroy());
      const move = (row,cursor)=>{
        if (row.end.nextSibling === cursor) {return;}
        let node = row.start;while (node) {const next = node.nextSibling;insertNode(Dom,parent,node,cursor);if (node === row.end) {break;}node = next;}
        metric('structuralChanges');
      };
      binding(source,locals,owner,sourceValue=>{
        const values = schemaIteration(sourceValue);
        const entries = values && typeof values === 'object' ? Object.entries(values) : [],next = [];const keys = new Set();
        keyDependencies.run(() => {
          for (const [key,value] of entries) {
            const inner = Object.assign(Object.create(locals),{[name]: value});Object.defineProperty(inner,iterationScope,{value: true});if (keyName !== null) {inner[keyName] = Array.isArray(values) ? Number(key) : key;}
            keyLocals = inner;const explicit = keyValue();const identity = explicit == null ? (Array.isArray(values) ? Number(key) : key) : explicit;
            if (keys.has(identity)) {throw new TypeError(`Duplicate schema iteration key: ${identity}`);}keys.add(identity);next.push({identity,inner});
          }
        });
        for (const [key,row] of rows) {if (!keys.has(key)) {row.owner.destroy();rows.delete(key);metric('structuralChanges');}}
        const ordered = [];
        for (const {identity,inner} of next) {
          let row = rows.get(identity);
          if (row) {Object.assign(row.locals,inner);} else {
            const rowOwner = scope(),rowBounds = range(parent,end,rowOwner);row = {...rowBounds,owner: rowOwner,locals: inner};rows.set(identity,row);
            // The row owns both edges; its direct conditional can use the end.
            draw(projectSchema(entry,['for']),parent,row.end,row.locals,rowOwner,childProps,row.end);
            metric('structuralChanges');
          }
          ordered.push(row);
        }
        // Moving a focused ancestor via insertBefore blurs it in browsers.
        // Keep that row attached and reorder only the surrounding ranges.
        const active = parent.getRootNode().activeElement ?? parent.ownerDocument.activeElement;
        const pivot = ordered.findIndex(row=>{for (let n = row.start.nextSibling;n && n !== row.end;n = n.nextSibling) {if (n === active || n.contains?.(active)) {return true;}} return false;});
        const place = (first,last,cursor)=>{for (let i = last;i >= first;i--) {move(ordered[i],cursor);cursor = ordered[i].start;}};
        if (pivot < 0) {place(0,ordered.length - 1,end);} else {place(pivot + 1,ordered.length - 1,end);place(0,pivot - 1,ordered[pivot].start);}
      },true);return;
    }
    if (Object.hasOwn(entry,'if')) {
      const end = borrowedEnd ?? insertionPoint(parent,before,owner);
      let child,previous;
      owner.add(()=>child?.destroy());
      const conditional = Object.hasOwn(entry,'then');
      const yes = conditional ? entry.then : !['$el','$cmp'].some(key=>Object.hasOwn(entry,key)) ? entry.children : projectSchema(entry,['if']);
      const helpCell = isHelpOutlet(entry) ? cellFor(entry) : undefined;
      const renderBranch = flag=>{
        child?.destroy();child = undefined;metric('structuralChanges');
        const branch = flag ? yes : conditional ? (helpCell?.current ?? entry).else : undefined;
        if (branch == null || branch === false) {return;}
        child = scope();
        // Only a directly nested conditional borrows this branch boundary.
        draw(branch,parent,end,locals,child,childProps,end);
      };
      if (helpCell) {
        let redraws = helpOutlets.get(helpCell);
        if (!redraws) {helpOutlets.set(helpCell,redraws = new Set());}
        const redraw = ()=>{if (!previous) {renderBranch(false);}};
        redraws.add(redraw);owner.add(()=>redraws.delete(redraw));
      }
      binding(entry.if,locals,owner,value=>{
        const flag = Boolean(value);
        if (flag !== previous) {previous = flag;renderBranch(flag);}
      },false,true);
      return;
    }
    if (Object.hasOwn(entry,'$cmp')) {
      const component = typeof entry.$cmp === 'string' ? (Object.hasOwn(components,entry.$cmp) ? components[entry.$cmp] : undefined) : entry.$cmp;
      if (typeof component !== 'function') {throw new TypeError(`Unknown component factory: ${String(entry.$cmp)}`);}
      const container = Dom.createElement('span');displayContents(Dom,container);insertNode(Dom,parent,container,before);
      let instance,mounted = false,componentKey,generation = 0;const childScopes = new Set();
      const authored = entry.slots;
      const slotContent = name=>Object.hasOwn(authored ?? {},name) && authored[name] != null ? authored[name] : name === 'default' ? entry.children : undefined;
      const mountOutlet = (content,target,beforeChild,slotData,inheritedProps,tracked = false)=>{
        const child = scope();let closed = false;
        const finish = (remove,bulkRemovalRoot = removedSubtree)=>{
          if (closed) {return;}closed = true;childScopes.delete(destroy);
          const previous = removeDom,subtree = removedSubtree;
          // An outlet mounted outside the removed ancestor is not removed with it.
          removeDom = remove ?? (removeDom || (bulkRemovalRoot !== undefined && !containsOutletTarget(bulkRemovalRoot,target)));
          removedSubtree = remove !== undefined || removeDom ? undefined : bulkRemovalRoot;
          try {child.destroy();} finally {removeDom = previous;removedSubtree = subtree;}
        };
        const destroy = remove=>finish(remove);
        destroy[destroyWithRemovalRoot] = boundary=>finish(undefined,boundary);
        const setProps = next=>{
          assignScopeProperties(childLocals,next);
          if (Object.hasOwn(next,'node')) {childLocals[formKitParent] = next.node;}
        };
        const childLocals = Object.create(locals);
        function put(next) {
          for (const key of Reflect.ownKeys(childLocals)) {if (key !== scopedEffects) {delete childLocals[key];}}
          setProps(next);
        }
        const outletEffects = tracked ? {effects: new Set(),parent: locals[scopedEffects]} : undefined;
        if (outletEffects) {Object.defineProperty(childLocals,scopedEffects,{value: outletEffects});}
        setProps(slotData);childScopes.add(destroy);
        draw(content,target,beforeChild,childLocals,child,inheritedProps);
        return tracked ? {
          update(next = {}) {if (closed) {return;}put(next);for (const effect of [...outletEffects.effects]) {if (outletEffects.effects.has(effect)) {effect();}}},
          destroy,[destroyWithRemovalRoot]: destroy[destroyWithRemovalRoot],
        } : destroy;
      };
      const dispose = ()=>{generation++;const callback = instance?.destroy;if (childScopes.has(callback)) {callback();} else if (callback) {destroyOwned(instance,callback);} for (const automaticallyDestroy of childScopes) {automaticallyDestroy();} if (removeDom) {Dom.detachContents(container);}};
      owner.add(()=>{dispose();if (removeDom) {removeNode(Dom,container);}});
      // Framework-neutral boundary: factories adapt Marionette Views (or DOM)
      // explicitly. React/Vue component objects are not interchangeable here.
      let explicit = {},bound = {},ready = false,lastProps,lastPropKeys;
      const hostedView = hostedViewFactories.has(component);
      const retainStaticFactory = hostedView || (childProps && (Object.values(authored ?? {}).some(content=>content != null) || locals[scopedEffects]));
      const applyProps = ()=>{
        if (!ready) {return;} const props = {...(childProps?.() ?? {}),...(bound ?? {}),...(explicit ?? {})};
        if (mounted && retainStaticFactory && typeof instance?.update !== 'function') {
          if (hostedView) {
            if (Object.is(componentKey,props.key) && equalHostedProps(props,lastProps,lastPropKeys)) {return;}
          } else {
            const keys = Object.keys(props);
            if (keys.length === Object.keys(lastProps).length && keys.every(key=>Object.hasOwn(lastProps,key) && Object.is(props[key],lastProps[key]))) {return;}
          }
        }
        if (mounted && Object.is(componentKey,props.key) && typeof instance?.update === 'function') {instance.update(props);return;}
        if (mounted) {dispose();instance = undefined;mounted = false;}
        const current = generation;
        const renderChildren = (target = container,beforeChild = null,slotData = {},inheritedProps)=>current !== generation ? disposeNothing : mountOutlet(slotContent('default'),target,beforeChild,slotData,inheritedProps);
        const renderSlot = (name,target = container,beforeChild = null,slotData = {})=>{
          const content = slotContent(name);
          if (content == null || current !== generation) {return undefined;}
          return mountOutlet(content,target,beforeChild,slotData,undefined,true);
        };
        instance = component({props,context,locals,schemaData: data,parentNode: locals[formKitParent] ?? parentNode ?? read('node',locals),domRoot: locals[formKitDomRoot] ?? domRoot,configScope: locals[formKitScope] ?? configScope,hasChildren: slotContent('default') !== undefined,schemaChildren: entry.children,[authoredComponentSlots]: authored,host: container,renderChildren,renderSlot});componentKey = props.key;
        if (hostedView) {lastPropKeys = Object.keys(props);lastProps = snapshotHostedEntries(props,lastPropKeys);} else {lastProps = props;}
        mounted = true;
      };
      if (entry.bind) {binding(entry.bind,locals,owner,next=>{bound = next;applyProps();},false,false,hostedView);}
      valueBinding(entry.props ?? {},locals,owner,next=>{explicit = next;applyProps();},'',false,false,hostedView);
      ready = true;if (childProps) {registerEffect(applyProps,locals,owner);}applyProps();if (typeof instance?.refresh === 'function') {const refresh = ()=>instance?.refresh?.();registerEffect(refresh,locals,owner);} return;
    }
    if (!Object.hasOwn(entry,'$el')) {throw new TypeError('Unsupported official section node');}
    if (entry.$el === null) {draw(entry.children,parent,before,locals,owner);return;}
    if (entry.$el === 'text') {draw(entry.children,parent,before,locals,owner);return;}
    if (typeof entry.$el === 'string' && entry.$el.startsWith('$')) {
      const end = borrowedEnd ?? insertionPoint(parent,before,owner);let child = scope(),previous;owner.add(()=>child.destroy());
      binding(entry.$el,locals,owner,tag=>{if (tag === previous) {return;}previous = tag;child.destroy();child = scope();if (tag != null) {draw(projectSchema(entry,[],{$el: tag}),parent,end,locals,child,childProps);}});return;
    }
    if (typeof entry.$el !== 'string') {throw new TypeError('Section tag must resolve to a string');}
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const inSvg = entry.$el === 'svg' || (parent.namespaceURI === svgNamespace && parent.localName !== 'foreignObject');
    const element = inSvg ? parent.ownerDocument.createElementNS(svgNamespace,entry.$el) : Dom.createElement(entry.$el);insertNode(Dom,parent,element,before);owner.add(()=>{if (removeDom) {removeNode(Dom,element);}});
    const section = entry.meta?.section;
    const refs = typeof section === 'string' && !locals[iterationScope] ? read('__fkSectionRefs',locals) : undefined;
    let syncAutomaticRef;
    if (refs && typeof refs === 'object') {
      let captured = false;
      syncAutomaticRef = capture=>{
        if (capture === captured) {return;}captured = capture;
        if (capture) {refs[section] = element;} else if (refs[section] === element) {refs[section] = null;}
      };
      owner.add(()=>syncAutomaticRef(false));
    }
    let elementRef;owner.add(()=>{if (typeof elementRef === 'function') {elementRef(null);}});
    const listeners = new Map();owner.add(()=>{for (const {event,fn,options} of listeners.values()) {element.removeEventListener(event,fn,options);}});
    const ownedAttrs = new Set();let attrOwner = scope(),classValue,styleValue;owner.add(()=>attrOwner.destroy());
    function attr(name,value) {
      if (name === 'key') {return;}ownedAttrs.add(name);if (name === 'ref') {syncAutomaticRef?.(false);if (elementRef === value) {return;} if (typeof elementRef === 'function') {elementRef(null);}elementRef = value;if (typeof value === 'function') {value(element);} return;} if (/^on[A-Z]/.test(name)) {
        const passive = /Passive$/i.test(name),event = name.slice(2).replace(/Passive$/i,'').toLowerCase(),options = passive ? {passive: true} : undefined;
        const previous = listeners.get(name);if (previous?.fn === value) {return;}
        if (previous) {element.removeEventListener(previous.event,previous.fn,previous.options);}
        if (typeof value === 'function') {element.addEventListener(event,value,options);listeners.set(name,{event,fn: value,options});} else {listeners.delete(name);} return;
      }
      // Raw markup belongs to a dedicated section outlet, not managed contents.
      if (name === 'innerHTML') {
        if (!allowRawHtml) {throw new TypeError('Authored schema raw HTML unsupported');}
        if (entry.children != null) {throw new TypeError('Section raw HTML requires a dedicated element without managed children');}
        const next = value == null ? '' : String(value);
        if (element.innerHTML !== next) {Dom.setUnsafeHtml(element,next);metric('domWrites');}
        return;
      }
      if (name === 'style' && (value == null || typeof value === 'object')) {
        const next = value ?? {},previous = styleValue && typeof styleValue === 'object' ? styleValue : {};
        applyStyle(Dom,element,next,previous,typeof styleValue === 'string');
        styleValue = {...next};return;
      }
      if (name === 'style') {if (styleValue === value) {return;}styleValue = value;}
      if (name === 'class') {if (value && typeof value === 'object') {value = Array.isArray(value) ? value.filter(Boolean).join(' ') : Object.keys(value).filter(key=>value[key]).join(' ');} if (classValue === value) {return;}classValue = value;}
      if (name === 'multiple' || name === 'readOnly' || name === 'required' || name === 'autofocus') {const next = !!value && value !== 'false';if (element[name] !== next) {element[name] = next;metric('domWrites');} return;}
      if (name === 'value' && ['INPUT','TEXTAREA','SELECT','OPTION','BUTTON','PROGRESS','METER','LI','PARAM'].includes(element.tagName)) {
      // An option without a value attribute derives its value from label text.
      // Materialize explicit empty values before children are inserted, too.
        if (element.tagName === 'OPTION' && value == null) {if (element.hasAttribute('value')) {Dom.setAttributes(element,{value: null});metric('domWrites');} return;}
        const next = String(value ?? '');if (element.value !== next || (element.tagName === 'OPTION' && !element.hasAttribute('value'))) {element.value = next;metric('domWrites');} return;
      }
      if (name === 'selected') {const next = !!value;if (element.selected !== next) {element.selected = next;metric('domWrites');} return;}
      if (name === 'checked') {const next = !!value;if (element.checked !== next) {element.checked = next;metric('domWrites');} return;}
      if (name === 'disabled') {const next = !!value && value !== 'false';if (element.disabled !== next) {element.disabled = next;metric('domWrites');} return;}
      if ((name.startsWith('aria-') || name.startsWith('data-')) && typeof value === 'boolean') {value = String(value);}
      if (value === undefined || value === null || value === false) {if (element.hasAttribute(name)) {Dom.setAttributes(element,{[name]: null});metric('domWrites');}} else {const next = String(value);if (element.getAttribute(name) !== next) {Dom.setAttributes(element,{[name]: next});metric('domWrites');}}
    }
    function removeAttr(name,value) {
      if (name !== 'ref') {attr(name,value);return;}
      // Clearing a key is different from supplying an explicit undefined ref.
      ownedAttrs.delete(name);
      if (typeof elementRef === 'function') {elementRef(null);}
      elementRef = undefined;syncAutomaticRef?.(true);
    }
    const applyAttrs = next=>{
      attrOwner.destroy();attrOwner = scope();const inherited = childProps?.() ?? {};const previous = new Set(ownedAttrs);ownedAttrs.clear();
      // A whole conditional attrs bag replaces the section's bind source.
      const conditionalAttrs = isConditional(next.attrs);
      const hasBind = !conditionalAttrs && next.bind;
      let boundNames;
      if (hasBind) {
        // FormKit excludes declared keys from bind, then assigns raw literals
        // under their normalized names. Protect both spellings on updates.
        const names = Object.getOwnPropertyNames(next.attrs ?? {}),explicit = new Set(names);
        for (const {key} of schemaValueKeys(next.attrs ?? {})) {explicit.add(key);}
        boundNames = values=>Object.keys(values ?? {}).filter(key=>!explicit.has(key));
      }
      if (childProps) {
        let bound = {},explicit = {},ready = false,last = previous;
        const apply = ()=>{if (!ready) {return;} const values = {...inherited,...bound,...explicit};ownedAttrs.clear();for (const [key,value] of Object.entries(values)) {attr(key,value);} for (const key of last) {if (!ownedAttrs.has(key)) {removeAttr(key,undefined);ownedAttrs.delete(key);}}last = new Set(ownedAttrs);};
        const setExplicit = name => value => {explicit[name] = value; apply();};
        if (hasBind) {binding(next.bind,locals,attrOwner,value=>{bound = Object.fromEntries(boundNames(value).map(key=>[key,value[key]]));apply();});}
        if (conditionalAttrs) {valueBinding(next.attrs,locals,attrOwner,value=>{explicit = value ?? {};apply();});} else {bindExplicitAttributes(next.attrs ?? {},locals,attrOwner,setExplicit);}
        ready = true;apply();return;
      }
      // Explicit schema attrs override `bind`, even when their dependencies did
      // not change on this notification. Never let the lower-priority bag write
      // those attributes (or remove them when the bag is cleared).
      let boundKeys = [];if (hasBind) {binding(next.bind,locals,attrOwner,values=>{const keys = boundNames(values);for (const key of boundKeys) {if (key === 'ref' ? !keys.includes(key) : !(key in (values ?? {}))) {removeAttr(key,inherited[key]);}}boundKeys = keys;for (const key of boundKeys) {attr(key,values[key]);}});}
      if (conditionalAttrs) {
        let previousKeys = [];
        valueBinding(next.attrs,locals,attrOwner,values=>{values = values ?? {};for (const key of previousKeys) {if (key === 'ref' ? !Object.prototype.propertyIsEnumerable.call(values,key) : !(key in values)) {removeAttr(key,inherited[key]);}}previousKeys = Object.keys(values);for (const [key,value] of Object.entries(values)) {attr(key,value);}});
      } else {
        bindExplicitAttributes(next.attrs ?? {},locals,attrOwner,name=>value=>attr(name,value));
      }
      for (const name of previous) {if (!ownedAttrs.has(name)) {removeAttr(name,undefined);ownedAttrs.delete(name);}}
    };
    const record = {cell: cellFor(entry),apply: applyAttrs};
    elements.add(record);owner.add(()=>elements.delete(record));applyAttrs(entry);if (syncAutomaticRef && !ownedAttrs.has('ref')) {syncAutomaticRef(true);}
    if (childProps) {const update = ()=>applyAttrs(record.cell.current);registerEffect(update,locals,owner);}
    if (entry.children !== undefined) {
      const descendants = scope();
      // Remove this owned element as one subtree, as browser renderers do.
      // Descendant resources still dispose, retaining detached DOM ancestry.
      owner.add(()=>{
        if (!removeDom) {descendants.destroy();return;}
        const previous = removedSubtree;
        removeDom = false;removedSubtree = element;
        try {descendants.destroy();} finally {removeDom = true;removedSubtree = previous;}
      });
      draw(entry.children,element,null,locals,descendants);
    } else {draw(entry.children,element,null,locals,owner);}
  }
  try {draw(schema,host,null,{},root);} catch (error) {
    // The caller cannot own this renderer until the initial draw returns.
    dead = true;registry.destroy();root.destroy();effects.clear();
    throw error;
  }
  const unsubscribe = subscribeReactiveStore(context,()=>{if (dead) {return;}metric('contextNotifications');for (const effect of [...effects]) {if (effects.has(effect)) {effect();}}});
  // Attribute-only schema changes retain DOM and mount-owned plugin resources.
  // The stock help outlet can also change its fallback tag without redrawing its siblings.
  const setSchema = next=>{
    if (dead) {return false;}
    const pairs = [],changedHelp = new Set(),changedHelpTags = new WeakSet(),nextByOld = new WeakMap(),oldByNext = new WeakMap();
    const match = (before,after,replaceHelpTag = false)=>{
      if (!before || !after || typeof before !== 'object' || typeof after !== 'object') {return Object.is(before,after);}
      const array = Array.isArray(before),prototype = Object.getPrototypeOf(before);
      if (array !== Array.isArray(after) || prototype !== Object.getPrototypeOf(after)) {return false;}
      // Opaque values can carry state outside their own property descriptors.
      if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) {return Object.is(before,after);}
      if (nextByOld.has(before)) {
        return nextByOld.get(before) === after && (replaceHelpTag || !changedHelpTags.has(before));
      }
      if (replaceHelpTag) {changedHelpTags.add(before);}
      if (oldByNext.has(after)) {return false;}
      nextByOld.set(before,after);oldByNext.set(after,before);
      const a = Object.getOwnPropertyDescriptors(before),b = Object.getOwnPropertyDescriptors(after),dom = Object.hasOwn(a,'$el');
      const keys = object=>Object.keys(object).filter(key=>!dom || !['attrs','bind'].includes(key));
      const ak = keys(a),bk = keys(b);if (ak.length !== bk.length || ak.some(key=>!bk.includes(key))) {return false;}
      if (dom) {
        const attrsA = a.attrs,attrsB = b.attrs;if (attrsA?.get || attrsB?.get) {return false;}
        const keyA = Object.getOwnPropertyDescriptor(attrsA?.value ?? {},'key'),keyB = Object.getOwnPropertyDescriptor(attrsB?.value ?? {},'key');
        if (keyA?.get !== keyB?.get || !Object.is(keyA?.value,keyB?.value)) {return false;}
      }
      for (const key of ak) {
        const x = a[key],y = b[key];
        if (x.get || x.set || y.get || y.set) {return false;}
        if (replaceHelpTag && key === '$el') {continue;}
        if (key === 'else' && isHelpOutlet(before) && isHelpOutlet(after) && isPlainHelp(x.value) &&
            isPlainHelp(y.value) && ownValue(x.value,'$el') !== ownValue(y.value,'$el')) {
          const cell = cellFor(before);
          if (!helpOutlets.get(cell)?.size || !match(x.value,y.value,true)) {return false;}
          changedHelp.add(cell);
        } else if (!match(x.value,y.value)) {return false;}
      }
      pairs.push([before,after]);return true;
    };
    if (!match(schema,next)) {return false;}
    for (const [before,after] of pairs) {const cell = cellFor(before);cell.current = after;schemaCells.set(after,cell);}
    schema = next;
    const existing = changedHelp.size ? [...elements] : elements;
    for (const cell of changedHelp) {for (const redraw of [...helpOutlets.get(cell)]) {redraw();}}
    for (const record of existing) {if (elements.has(record)) {record.apply(record.cell.current);}}
    return true;
  };
  return {setSchema,update() {for (const effect of [...effects]) {if (effects.has(effect)) {effect();}}},refresh() {for (const effect of [...effects]) {if (effects.has(effect)) {effect(true);}}},destroy(remove = true,bulkRemovalRoot) {if (dead) {return;}removeDom = remove;removedSubtree = bulkRemovalRoot;dead = true;unsubscribe();registry.destroy();root.destroy();effects.clear();removedSubtree = undefined;}};
}

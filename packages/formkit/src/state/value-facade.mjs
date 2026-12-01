// Marionette adapter conveniences, not additions to FormKit's upstream API.
import { cloneAny, eq, isPojo } from '@formkit/utils';
const merge = (base,patch)=>Object.fromEntries(Object.entries({...base,...patch}).map(([key,value])=>[key,isPojo(base?.[key]) && isPojo(patch[key]) ? merge(base[key],patch[key]) : value]));
// Core initializes nested containers during hydration and otherwise retains a
// missing child's old value. Give active owned fields explicit empty slots in a
// detached replacement branch, leaving Core to perform its normal input work.
function completeBranch(node,value) {
  if (node.type === 'input' || value === null || typeof value !== 'object' ||
    (node.type === 'list' ? !Array.isArray(value) : Array.isArray(value))) { return; }
  for (const child of node.children) {
    if (!Object.hasOwn(value,child.name)) {
      // List membership belongs to its declarations/model. Do not create rows.
      if (node.type === 'list') { continue; }
      Object.defineProperty(value,child.name,{value: child.type === 'group' ? {} : child.type === 'list' ? [] : undefined,
        enumerable: true,writable: true,configurable: true});
    }
    completeBranch(child,value[child.name]);
  }
}
export function installValueFacade({node, el, metrics, signal, hasListeners, publish, getTracker}) {
  Object.assign(metrics,{valueSnapshots: 0,resetComparisonSnapshots: 0,valueChangeEvents: 0,stateEvents: 0,facadeListeners: 0});
  const pendingInputs = new WeakMap();
  const count = key=>{if (metrics.enabled) {metrics[key]++;}};
  let dirty = false, source = 'programmatic', operation, nativeEvent;
  const snapshot = ()=>{count('valueSnapshots');return cloneAny(node.value);};
  const state = ()=>({submitted: !!node.context?.state.submitted,submitting: !!node.context?.state.loading,valid: node.ledger.value('blocking') === 0,errors: node.store.reduce((items,message)=>message.type === 'error' ? [...items,String(message.value)] : items,[])});
  const emitState = ()=>{if (signal.aborted || !hasListeners('form:state','onFormState')) {return;}count('stateEvents');publish('form:state',state());};
  const emitChange = origin=>{
    if (signal.aborted || !hasListeners('form:change','onFormChange')) {return;}
    count('valueChangeEvents');publish('form:change',snapshot(),state(),{source: origin});
  };
  const committed = event=>{
    if (signal.aborted || event.origin !== node) {return;}
    if (operation) {return;}
    const changed = dirty;dirty = false;
    if (changed) {
      const origin = source;
      source = 'programmatic';
      emitChange(origin);
    }
    emitState();
  };
  const topology = ()=>{dirty = true;if (!operation) {committed({origin: node});}};
  const receipts = [node.on('childRemoved.deep',topology),node.on('input.deep',event=>{
    if (!event.origin.isCreated) {return;}
    const origin = operation?.source ?? (nativeEvent?.eventPhase ? 'user' : 'programmatic');
    if (event.origin.type === 'input') {pendingInputs.set(event.origin,{value: event.origin.value,source: origin});} else if (event.origin === node && !eq(node.value,event.payload)) {dirty = true;source = origin;}
  }),node.on('commitRaw.deep',event=>{
    const pending = pendingInputs.get(event.origin);if (!pending) {return;}pendingInputs.delete(event.origin);
    if (!eq(pending.value,event.payload)) {dirty = true;source = pending.source;}
  }),node.on('commit',committed),...['message-added.deep','message-updated.deep','message-removed.deep'].map(name=>node.on(name,()=>{if (!operation) {emitState();}}))];
  const capture = event=>{nativeEvent = event;};
  el.addEventListener('input',capture,true);el.addEventListener('change',capture,true);if (metrics.enabled) {metrics.facadeListeners = receipts.length + 2;}
  const batch = (name,callback)=>{
    if (signal.aborted) {return;}
    const origin = name === 'resetForm' ? 'reset' : 'programmatic';
    const before = name === 'resetForm' ? (count('resetComparisonSnapshots'),cloneAny(node.value)) : undefined;
    const outer = operation;operation = {source: origin};const leave = getTracker()?.enter(origin);
    let result;
    try {result = callback();} finally {leave?.();operation = outer;}
    source = origin;if (name === 'resetForm') {dirty = !eq(before,node.value);} if (!outer) {committed({origin: node});}
    return result;
  };
  const setValues = (values,options = {})=>{
    if (signal.aborted) {return;}
    const patch = cloneAny(values),candidate = options.merge === false ? {...node.value,...patch} : merge(node.value,patch);
    if (options.merge === false) {
      for (const child of node.children) { if (Object.hasOwn(patch,child.name)) { completeBranch(child,candidate[child.name]); } }
    }
    const changed = !eq(candidate,node.value),previous = operation;operation = {source: options.source ?? 'programmatic'};
    const leave = getTracker()?.enter('programmatic');
    try {if (changed) {node.input(candidate,false);}} finally {leave?.();operation = previous;}
    dirty = false;
    if (changed && options.notify !== false) {emitChange(options.source ?? 'programmatic');}
    source = 'programmatic';emitState();
  };
  // Core.clearErrors visits mounted nodes. Queue empty replacements at former
  // addresses as well, so its missed-message buffer cannot restore stale errors.
  let errorAddresses = new Set();
  const setErrors = (errors = [],fieldErrors = {})=>{if (signal.aborted) {return;}node.clearErrors(true,`${node.name}-set`);const next = {...Object.fromEntries([...errorAddresses].map(address=>[address,[]])),...fieldErrors};errorAddresses = new Set(Object.keys(fieldErrors));node.setErrors(errors,next);};
  const destroy = ()=>{for (const receipt of receipts) {node.off(receipt);}el.removeEventListener('input',capture,true);el.removeEventListener('change',capture,true);metrics.facadeListeners = 0;};
  return {getValues: snapshot,getFormState: state,setValues,setErrors,batch,destroy};
}

// FormKit field-schema projection using the official expression compiler.
// DOM layout composition remains owned by schema-layout.mjs.
import { compile } from '@formkit/core';
import { eq } from '@formkit/utils';
import { createObserver } from '@formkit/observer';
import { createSchemaRegistry, createSchemaDependencies } from './schema-registry.mjs';
import { isSchemaPojo, isClassReset, schemaIteration, schemaValueKeys } from './schema-value.mjs';
import { projectSchema } from './section-renderer.mjs';
import { hasScopeProperty } from '../utils/scope-properties.mjs';
// Shared only by field projection and layout; never a user-requested key.
export const schemaFieldKey = Symbol('schema field fallback key');
// Native container children are projected only after their Core context exists.
export const schemaChildScope = Symbol('native schema child scope');
// Approved component defaults from frozen 0078606d, after prop precedence.
export const projectedFormKit = Symbol('projected FormKit component');
export const componentName = name => name || undefined;

export function schemaIdentity(input, resolve) {
  const bound = input.bind ? resolve(input.bind) : {};
  if (bound != null && (typeof bound !== 'object' || Array.isArray(bound))) {throw new TypeError('Field schema bind must resolve to a props object');}
  const identity = {bound,name: bound?.name,key: bound?.key};
  // Match explicit prop declaration order, without compiling raw literal values.
  for (const {source,key,raw} of schemaValueKeys(input)) {
    if (key === 'name' || key === 'key') {
      const declared = input[source], resolved = raw ? declared : resolve(declared);
      // Rendered name expressions share the existing anonymous-undefined path.
      // Literal/raw declarations and unrelated invalid result types stay unchanged.
      identity[key] = key === 'name' && !raw && typeof declared === 'string' &&
        declared.length > 1 && declared.startsWith('$') && (resolved === null || resolved === '') ?
        undefined : resolved;
    }
  }
  if (input[projectedFormKit]) {identity.name = componentName(identity.name);}
  return identity;
}

export function createSchemaController({ node, schema, onFields, data = {}, dataOnly = false, valuesRoot }) {
  if (!schema || typeof schema !== 'object') {throw new TypeError('Schema must be an array or schema object');}
  const expressions = new Map(), anonymousKeys = new WeakMap(), dependencies = createSchemaDependencies();
  let activeNode, activeScope = {}, currentData = data, dead = false, pending = false, latest, previousFields, revision = 0, consumed = 0;
  const registry = createSchemaRegistry(()=>{if (!dead) {observer.watch(evaluate,receive);apply(latest);}});
  function readValue(token) {
    if (token === 'get') {return registry.get;}
    const parts = token.split('.');
    let resolvedValue = currentData;
    if (hasScopeProperty(activeScope, parts[0])) {
      resolvedValue = activeScope;
    } else if (parts[0] === 'values' && (observedRoot || !dataOnly)) {
      resolvedValue = {values: (observedRoot ?? activeNode).value};
    } else if (parts[0] === 'value' && observedRoot) {
      resolvedValue = {value: activeNode.value};
    }
    if (!hasScopeProperty(resolvedValue, parts[0])) {return undefined;}
    let owner;
    for (const part of parts) { owner = resolvedValue; resolvedValue = resolvedValue?.[part]; }
    return typeof resolvedValue === 'function' ? resolvedValue.bind(owner) : resolvedValue;
  }
  // Track only scalar Core reads during initial field acquisition.
  let initialReads,read = readInitial;
  function stopInitialReads() {initialReads = null;read = readValue;}
  function readInitial(token) {
    const result = readValue(token);
    if (initialReads === null) {return result;}
    const root = token.split('.',1)[0];
    const core = !hasScopeProperty(activeScope,root) &&
      ((root === 'values' && (observedRoot || !dataOnly)) || (root === 'value' && observedRoot));
    // Registry, callable and aggregate reads can change independently.
    if (typeof result === 'function' || (core && result !== null && typeof result === 'object')) {
      stopInitialReads();
    } else if (core) {
      (initialReads ??= new Map()).set(token, result);
    }
    return result;
  }
  // Unlike literal prop strings, every string condition is an expression.
  function condition(input, locals) {
    return value(typeof input === 'string' && !input.startsWith('$') ? '$: ' + input : input, locals);
  }
  function value(input, locals, key = '', deep = false, arrayBag = false) {
    if (typeof input === 'string' && input.length > 1 && input.startsWith('$')) {
      if (isClassReset(input,key)) {return input;} // FormKit class reset directive, not an expression.
      let expression = expressions.get(input);
      if (!expression) { expression = compile(input).provide(tokens => Object.fromEntries(tokens.map(token => [token, () => read(token)]))); expressions.set(input, expression); }
      const old = activeScope; activeScope = locals;
      try { return expression(); } finally { activeScope = old; }
    }
    if (isSchemaPojo(input) && Object.hasOwn(input,'if') && Object.hasOwn(input,'then')) {
      return value(condition(input.if,locals) ? input.then : input.else,locals,key,false,true);
    }
    if (isSchemaPojo(input) || ((deep || arrayBag) && Array.isArray(input))) {
      const entries = Object.fromEntries(Array.from(schemaValueKeys(input,deep,true),({source,key: propertyName,raw,deep: nested})=>
        [propertyName,raw ? input[source] : value(input[source],locals,propertyName,nested)]));
      return Array.isArray(input) ? Object.assign(new Array(input.length),entries) : entries;
    }
    return input;
  }
  function project(input, locals = {}, loopKeys = [], origin = input) {
    if (input == null || input === false) {return [];}
    if (Array.isArray(input)) {return input.flatMap(entry => project(entry, locals, loopKeys));}
    if (typeof input !== 'object') {throw new TypeError('Field schema entries must be objects');}
    if (input.for) {
      if (!Array.isArray(input.for) || ![2, 3].includes(input.for.length)) {throw new TypeError('Schema for requires [value, source] or [value, key, source]');}
      const [name] = input.for, keyName = input.for.length === 3 ? input.for[1] : null;
      const items = schemaIteration(value(input.for.at(-1), locals));
      if (!items || typeof items !== 'object') {return [];}
      return Object.keys(items).flatMap(key => project(projectSchema(input,[],{for: undefined}), { ...locals, [name]: items[key], ...(keyName !== null ? { [keyName]: Array.isArray(items) ? Number(key) : key } : {}) }, [...loopKeys,key], origin));
    }
    if (Object.hasOwn(input, 'if') && !condition(input.if, locals)) {return project(input.else, locals,loopKeys);}
    if (Object.hasOwn(input, 'then') && !Object.hasOwn(input, '$formkit')) {return project(input.then, locals,loopKeys);}
    if (!Object.hasOwn(input, '$formkit')) {throw new TypeError('Use createLayoutController for DOM layout nodes');}
    const {bound,name,key: declaredKey} = schemaIdentity(input,item=>value(item,locals));
    let type = value(input.$formkit,locals);
    if (input[projectedFormKit]) {type ??= 'text';}
    if (typeof type !== 'string' || !type || (name !== undefined && (!['string', 'number'].includes(typeof name) || String(name) === ''))) {throw new TypeError('Field schema requires a resolved type and name');}
    const field = { ...(bound ?? {}), type };
    if (name !== undefined) {field.name = String(name);} else {delete field.name;}
    field.key = declaredKey;
    if (name === undefined && field.key === undefined) {
      if (Object.hasOwn(input,schemaFieldKey)) {field.key = value(input[schemaFieldKey],locals);} else {let keys = anonymousKeys.get(origin);if (!keys) {keys = new Map();anonymousKeys.set(origin,keys);} const path = JSON.stringify(loopKeys);if (!keys.has(path)) {keys.set(path,Symbol('schema field'));}field.key = keys.get(path);}
    }
    for (const {source,key,raw,deep} of schemaValueKeys(input,false,true)) {
      if (['$formkit', 'name', 'if', 'else', 'for', 'children', 'key', 'bind'].includes(key)) {continue;}
      field[key] = raw ? input[source] : value(input[source],locals,key,deep);
    }
    if (Object.hasOwn(input, 'children')) {
      field.children = Array.isArray(input.children) || ['group', 'list'].includes(type) ? project(input.children, locals,loopKeys) : input.children;
      if (!['group','list'].includes(type)) {field.__schemaScope = locals;field.__schemaData = currentData;}
    }
    if (input[schemaChildScope]) {field[schemaChildScope] = true;}
    return [field];
  }
  function validateNames(fields) {
    const names = new Set();
    for (const field of fields) {
      if (field.name !== undefined && names.has(field.name)) {throw new TypeError(`Duplicate active schema field: ${field.name}`);}
      if (field.name !== undefined) {names.add(field.name);}
      if (Array.isArray(field.children)) {validateNames(field.children ?? []);}
    }
  }
  const observer = createObserver(node);
  const observedRoot = valuesRoot && (valuesRoot === node ? observer : createObserver(valuesRoot,observer.deps));
  const apply = fields => { if (dead) {return;} consumed = revision; validateNames(fields); if (eq(previousFields, fields)) {return;} onFields(fields); previousFields = fields; };
  function unchanged() {
    for (const [token, previous] of initialReads) {
      if (!Object.is(readValue(token), previous)) {return false;}
    }
    return true;
  }
  const evaluate = observed => {
    try {
      if (latest && initialReads) {
        if (unchanged()) {return latest;}
        initialReads.clear();
      }
      return dependencies.run(() => { activeNode = observed; const fields = project(schema); validateNames(fields); return fields; });
    } catch (error) {
      stopInitialReads();
      return {error}; // Let Core reconcile dependencies before propagating the rejection.
    }
  };
  const receive = fields => { if (!Array.isArray(fields)) {throw fields.error;} latest = fields; revision++; if (pending || dead) {return;} pending = true; queueMicrotask(() => { pending = false; if (!dead && consumed !== revision) {apply(latest);} }); };
  const destroy = () => { if (dead) {return;} dead = true; dependencies.destroy(); registry.destroy(); observer.kill(); if (observedRoot && observedRoot !== observer) {observedRoot.kill();} node.off(destroyReceipt); };
  const destroyReceipt = node.on('destroyed', destroy);
  try {
    observer.watch(evaluate, receive);
    apply(latest);
    const refresh = initialReads && !dead && consumed !== revision;
    stopInitialReads();
    if (refresh) {observer.watch(evaluate, receive);}
  } catch (error) {
    destroy();
    throw error;
  }
  return {
    destroy,
    // Plain data objects are deliberately not proxied. Call updateData after
    // external state changes; FormKit node dependencies update automatically.
    updateData(next) { if (dead) {return;} currentData = next ?? {}; observer.watch(evaluate, receive); apply(latest); },
    refresh() { if (dead) {return;} observer.watch(evaluate, receive); apply(latest); },
    get destroyed() { return dead; }
  };
}

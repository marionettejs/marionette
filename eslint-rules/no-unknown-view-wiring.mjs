import { createMarionetteAnalysis, unwrap, variableForIdentifier, walk } from '../tools/eslint/analysis.mjs';
import { PRIVATE_MEMBERS } from '../tools/eslint/framework-contract.mjs';

// Keep the plugin independent of both the runtime and the full API inventory.
// The consumer lint tests check these exemptions against callableInstanceMembers.
const sharedMethods = [
  '$', 'attachElContent', 'bindEvents', 'bindRequests', 'bindUIElements', 'createState',
  'delegateEntityEvents', 'delegateEvents', 'destroy', 'detachChildView', 'getOption', 'getState',
  'getTemplate', 'getUI', 'initialize', 'isAttached', 'isDestroyed', 'isRendered', 'listenTo',
  'listenToOnce', 'mergeOptions', 'mixinTemplateContext', 'normalizeMethods', 'normalizeUIKeys',
  'normalizeUIString', 'normalizeUIValues', 'off', 'on', 'once', 'preinitialize', 'render',
  'renderAttributes', 'serializeCollection', 'serializeData', 'serializeModel', 'stopListening', 'trigger',
  'triggerMethod', 'unbindEvents', 'unbindRequests', 'unbindUIElements', 'undelegateEntityEvents',
  'undelegateEvents',
];
const frameworkMethods = {
  View: new Set([...sharedMethods,
    'addRegion', 'addRegions', 'emptyRegions', 'getChildView', 'getRegion', 'getRegions', 'hasRegion',
    'removeRegion', 'removeRegions', 'showChildView',
  ]),
  CollectionView: new Set([...sharedMethods,
    'addChildView', 'attachHtml', 'buildChildView', 'detachHtml', 'filter', 'getComparator',
    'getEmptyRegion', 'getFilter', 'isEmpty', 'removeChildView', 'removeComparator', 'removeFilter',
    'setComparator', 'setFilter', 'sort', 'swapChildViews',
  ]),
};
const eventMaps = ['events', 'modelEvents', 'collectionEvents', 'stateEvents', 'childViewEvents', 'triggers'];
const wiring = ['ui', 'regions', ...eventMaps];
const regionCalls = new Set(['showChildView', 'getChildView', 'detachChildView', 'removeRegion', 'getRegion']);

function literal(node) {
  node = unwrap(node);
  if (node?.type === 'Literal' && typeof node.value === 'string') { return node.value; }
}

function memberName(node) {
  return node.computed ? literal(node.property) : node.property.name;
}

// A spread, computed key or duplicate can replace any earlier declaration.
function properties(node) {
  node = unwrap(node);
  const entries = node?.type === 'ObjectExpression' ? node.properties :
    node?.type === 'ClassBody' ? node.body : undefined;
  if (!entries) { return; }
  const result = new Map();
  for (const entry of entries) {
    if (entry.static || entry.key?.type === 'PrivateIdentifier') { continue; }
    const key = entry.key?.name ?? literal(entry.key);
    if (entry.computed || key === undefined || result.has(key) || entry.decorators?.length) { return; }
    result.set(key, entry);
  }
  return result;
}

// Class fields are initialized after super() delegates events and registers Regions.
function constructionMap(entry) {
  if (entry?.type !== 'PropertyDefinition') { return properties(entry?.value); }
}

function checkView(context, view, members, own, calls, dynamicRegions) {
  const ui = properties(members.get('ui')?.value);
  const regions = view.type === 'View' && constructionMap(members.get('regions'));
  function checkUI(node, name, selectorToken = false) {
    if (ui && name !== undefined && ((selectorToken && !name) || !ui.has(name))) {
      context.report({ node, messageId: 'unknownUI', data: { name } });
    }
  }
  function selector(node) {
    if (!ui || members.has('normalizeUIString')) { return; }
    // Same token boundaries as normalizeUIString in src/mixins/ui.ts.
    for (const match of literal(node)?.matchAll(/@ui\.([a-zA-Z-_$0-9]*)/g) ?? []) {
      checkUI(node, match[1], true);
    }
  }

  for (const map of eventMaps) {
    const entries = constructionMap(own.get(map));
    if (!entries) { continue; }
    for (const { key, value } of entries.values()) {
      if (map === 'events' || map === 'triggers') { selector(key); }
      const name = literal(value);
      if (map !== 'triggers' && name !== undefined && !members.has(name) &&
          !frameworkMethods[view.type].has(name) && !PRIVATE_MEMBERS[view.type].has(name) && !(name in Object.prototype)) {
        context.report({ node: value, messageId: 'unknownHandler', data: { name, map } });
      }
    }
  }

  if (regions && own.has('regions') && !members.has('normalizeUIValues')) {
    for (const { value } of regions.values()) {
      selector(properties(value)?.get('el')?.value ?? value);
    }
  }
  for (const call of calls) {
    const method = memberName(call.callee);
    if (members.has(method)) { continue; }
    const node = call.arguments[0];
    const name = literal(node);
    if (method === 'getUI') { checkUI(node, name); }
    if (regions && !dynamicRegions && !members.has('getRegion') && regionCalls.has(method) &&
        name !== undefined && !regions.has(name)) {
      context.report({ node, messageId: 'unknownRegion', data: { name } });
    }
  }
}

function checkProgram(context, program) {
  const { sourceCode } = context;
  const { definitions, receiverDefinition, definitionForExpression, unresolvedBases } = createMarionetteAnalysis(sourceCode);
  const locals = new Map();
  const bases = new Set();
  const calls = new Map();
  const dynamicRegions = new Set();
  for (const view of definitions) {
    if (view.type !== 'View' && view.type !== 'CollectionView') { continue; }
    bases.add(view.base);
    if (view.node.decorators?.length) { continue; }
    const own = properties(view.kind === 'class' ? view.node.body : view.members);
    if (own && !own.has('constructor') && !own.has('options')) {
      locals.set(view, own);
      calls.set(view, []);
    }
  }
  if (!locals.size) { return; }

  // A mutable binding, registry entry or mixin can hide a local base. Follow
  // possible inputs only to suppress base reports, never to infer a child type.
  const seen = new Set();
  function markBase(expression) {
    const node = unwrap(expression);
    if (!node || seen.has(node)) { return; }
    seen.add(node);
    const known = definitionForExpression(node);
    if (known) { bases.add(known); return; }
    if (node.type === 'CallExpression') { node.arguments.forEach(markBase); return; }
    if (node.type === 'ConditionalExpression') { markBase(node.consequent); markBase(node.alternate); return; }
    if (node.type === 'LogicalExpression') { markBase(node.left); markBase(node.right); return; }
    const member = node.type === 'MemberExpression';
    const variable = variableForIdentifier(sourceCode, member ? unwrap(node.object) : node);
    for (const { identifier, writeExpr } of variable?.references ?? []) {
      if (!member) { markBase(writeExpr); continue; }
      const key = memberName(node);
      markBase(properties(writeExpr)?.get(key)?.value);
      const access = identifier.parent;
      if (access.type === 'MemberExpression' && access.object === identifier &&
          memberName(access) === key && access.parent.left === access) {
        markBase(access.parent.right);
      }
    }
  }
  unresolvedBases().forEach(markBase);

  // A write can supply a handler or replace one map. An unknown write can
  // replace anything. Keep unrelated declarations available for checking.
  function invalidate(target, name) {
    target = unwrap(target);
    let view = receiverDefinition(target);
    if (!view && target?.type === 'MemberExpression') {
      view = receiverDefinition(target.object);
      name = memberName(target);
    }
    if (name === undefined) {
      locals.delete(view);
    } else {
      locals.get(view)?.set(name, null);
    }
  }

  // Collect mutations before reporting, regardless of the order of methods.
  walk(sourceCode, program, node => {
    if (node.type === 'NewExpression' && node.arguments.length) {
      const options = properties(node.arguments[0]);
      if (!options || wiring.some(key => options.has(key))) {
        locals.delete(receiverDefinition(node));
      }
    }
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') {
      invalidate(node.left.object, memberName(node.left));
    }
    if (node.type === 'CallExpression' &&
        ['assign', 'defineProperty', 'defineProperties'].includes(node.callee.property?.name)) {
      invalidate(node.arguments[0]);
    }
    if (node.type !== 'MemberExpression') { return; }
    const name = memberName(node);
    if (name === 'prototype') { locals.delete(definitionForExpression(node.object)); }
    const view = receiverDefinition(node.object);
    if (!locals.has(view)) { return; }
    const parent = node.parent;
    if (name === 'mergeOptions' || name === undefined) { locals.delete(view); }
    if (name === 'addRegion' || name === 'addRegions') { dynamicRegions.add(view); }
    if (parent.type === 'CallExpression' && parent.callee === node) {
      calls.get(view).push(parent);
    }
  });

  // A local subclass can supply a base's missing names. Check only leaf declarations,
  // looking up each inherited map as a whole (Marionette does not merge map keys).
  for (const [view, own] of locals) {
    if (bases.has(view)) { continue; }
    const members = new Map(own);
    let base = view.base;
    while (locals.has(base)) {
      for (const [key, entry] of locals.get(base)) {
        // An inherited write can also change a map declared by the child.
        if (entry === null || !members.has(key)) { members.set(key, entry); }
      }
      if (dynamicRegions.has(base)) { dynamicRegions.add(view); }
      base = base.base;
    }
    if (base.frameworkRoot) { checkView(context, view, members, own, calls.get(view), dynamicRegions.has(view)); }
  }
}

export default {
  meta: {
    type: 'problem',
    diagnosticCode: 'MN0042',
    docs: { description: 'Check literal View wiring against local declarations.', recommended: false },
    messages: {
      unknownHandler: '{{map}} refers to an undeclared handler "{{name}}".',
      unknownUI: 'The ui map has no key "{{name}}".',
      unknownRegion: 'The regions map has no Region "{{name}}".',
    },
    schema: [],
  },
  create(context) {
    return {
      'Program:exit'(program) {
        if (program.body.some(node => node.type === 'ImportDeclaration' && node.source.value === 'marionette')) {
          checkProgram(context, program);
        }
      },
    };
  },
};

import { createNode, reset as resetNode } from '@formkit/core';
import { createI18nPlugin, en } from '@formkit/i18n';
import { createLibraryPlugin, inputs as nativeInputs } from '@formkit/inputs';
import * as nativeRules from '@formkit/rules';
import { createThemePlugin } from '@formkit/themes';
import { cloneAny, extend, kebab } from '@formkit/utils';
import { createValidationPlugin } from '@formkit/validation';
import { createFormComponents } from './field-renderer.mjs';
import { withPreparedDefaults } from '../runtime/config-scope.mjs';
import { diagnostics } from '../runtime/diagnostics.mjs';
import { formKitScope } from '../runtime/provider-scope.mjs';
import { bindings } from '../runtime/upstream-bindings.mjs';
import { createFieldCommitTracker } from '../state/field-commits.mjs';
import { createInputCompletion, createInputCompletionScope } from '../state/input-completion.mjs';
import { installValueFacade } from '../state/value-facade.mjs';
import { createValueProjection } from '../state/value-projection.mjs';

// Marionette 5.2 does not expose a public listener query. Keep this
// compatibility check at the View boundary, before capturing a form snapshot.
export function hasViewEventObserver(view,event,hook) {
  return typeof view[hook] === 'function' || !!view._rdEvents?.[event]?.length || !!view._rdEvents?.all?.length;
}

export function createFormSession({ el, Dom, cid, claimFieldName, hasListeners, publish, publishProvider }, options) {
  if (options.defaultConfig !== false) {options = withPreparedDefaults(options);}
  const lifetime = new AbortController();
  const placements = new Set();
  const pendingFieldMounts = new Set();
  const hostRoot = options.domRoot ?? el.getRootNode();
  const slots = options.slots ?? {};
  const metrics = createDiagnostics(options[diagnostics] === true);
  let fieldId = 0;
  const context = {
    el, cid, claimFieldName,
    _formKitDom: Dom,
    _domRoot: hostRoot.nodeType === 9 || hostRoot.host ? hostRoot : el.ownerDocument,
    _anonymousKeys: new WeakMap(),
    _configScopes: new WeakMap(),
    _sectionPrograms: new Map(),
    _pendingFieldMounts: pendingFieldMounts,
    nextFieldId: () => `mnjs-formkit-${cid}-${++fieldId}`,
    _schemaData: {...options.data, get values() {return context.node.value;}},
    get _ending() {return lifetime.signal.aborted;},
    [diagnostics]: metrics,
    onHostPlacement(callback) {
      placements.add(callback);
      return () => placements.delete(callback);
    },
  };
  context.components = createFormComponents(context, options.components, publishProvider);
  configureCore(context, options, slots, metrics);

  let tracker;
  const getTracker = () => tracker ??= createFieldCommitTracker(context.node, metrics, context._inputCompletionScope);
  const values = installValueFacade({node: context.node, el, metrics, signal: lifetime.signal, hasListeners, publish, getTracker: () => tracker});
  const observeFieldCommits = callback => {
    if (context._ending || !context.node.context) {return () => {};}
    return getTracker().observe(callback);
  };
  const whenPendingEditsSettled = settlement => {
    if (context._ending || !context.node.context) {
      return Promise.reject(new DOMException('FormKit edit observation ended.', 'AbortError'));
    }
    return getTracker().whenSettled(settlement);
  };
  let mounted = false, disposed = false;
  const retryFieldMounts = () => {
    if (context._ending) {return;}
    for (const check of pendingFieldMounts) {
      pendingFieldMounts.delete(check);
      queueMicrotask(check);
    }
  };
  const hostAttached = () => {
    if (context._ending) {return;}
    retryFieldMounts();
    for (const callback of [...placements]) {if (placements.has(callback)) {callback();}}
  };
  const rootAttached = () => {
    if (context._ending) {return;}
    if (!mounted) {mounted = true;context.node.emit('mounted');}
    hostAttached();
  };
  const close = () => lifetime.abort();
  const dispose = () => {
    if (disposed) {return;}
    disposed = true;
    close();
    placements.clear();
    pendingFieldMounts.clear();
    context._sectionPrograms.clear();
    tracker?.destroy();
    context._inputCompletionScope.destroy();
    values.destroy();
    context.node.destroy();
  };
  return {
    context, values, observeFieldCommits, whenPendingEditsSettled,
    reset() {values.batch('resetForm', () => {values.setErrors();resetNode(context.node);});},
    signal: lifetime.signal, rootAttached, hostAttached, close, dispose,
    createValueProjection: projectionOptions => createValueProjection({
      signal: lifetime.signal, whenPendingEditsSettled, setValues: values.setValues,
    }, projectionOptions),
  };
}

function createDiagnostics(enabled) {
  return {
    enabled,
    contextNotifications: 0, tokenChecks: 0, expressionEvaluations: 0,
    domWrites: 0, structuralChanges: 0, classRootEvaluations: 0,
    coreNodesCreated: 0, coreNodesDestroyed: 0, coreInputEvents: 0,
    coreCommitEvents: 0, coreMessageEvents: 0,
  };
}

function configureCore(context, options, slots, metrics) {
  const rootConfig = options.config?.rootConfig;
  const withDefaults = options.defaultConfig !== false;
  context.config = {
    ...(!rootConfig && withDefaults ? {locale: 'en', rootClasses: section => ({[`formkit-${kebab(section)}`]: true})} : {}),
    ...(!rootConfig && options.locale !== undefined ? {locale: options.locale} : {}),
    ...options.config,
    classes: options.classes ?? options.config?.classes,
    ...(options.messages ? {messages: options.messages} : {}),
  };
  const rootClasses = context.config.rootClasses;
  if (metrics.enabled && rootClasses) {
    context.config.rootClasses = (section, node) => {
      metrics.classRootEvaluations++;
      return rootClasses(section, node);
    };
  }
  const countCore = node => {
    metrics.coreNodesCreated++;
    for (const [event, key] of [
      ['input', 'coreInputEvents'], ['commit', 'coreCommitEvents'],
      ['message-added', 'coreMessageEvents'], ['message-updated', 'coreMessageEvents'],
      ['message-removed', 'coreMessageEvents'], ['destroyed', 'coreNodesDestroyed'],
    ]) {
      node.on(event, () => metrics[key]++);
    }
  };
  context._countCore = countCore;
  context.definitions = {...(withDefaults ? nativeInputs : {}),...options.inputs};
  context.initialValues = cloneAny(options.values ?? {});
  context._inputCompletionScope = createInputCompletionScope();
  const completion = createInputCompletion(context._inputCompletionScope);
  context.plugins = [
    completion.plugin,
    ...(metrics.enabled ? [countCore] : []),
    ...(withDefaults ? [
      createLibraryPlugin(context.definitions),
      createThemePlugin(options.theme, options.icons, options.iconLoaderUrl, options.iconLoader),
      bindings,
      createValidationPlugin({...nativeRules, ...options.rules}),
      createI18nPlugin(extend({en, ...options.locales}, options.messages ?? {})),
    ] : []),
    ...(options.plugins ?? []),
  ];
  if (options[formKitScope]) {
    context._providerScope = {
      options: {plugins: context.plugins, config: {rootConfig}},
      definitions: context.definitions,
    };
  }
  context.node = createNode({
    name: options.formProps?.name ?? 'form',
    value: context.initialValues,
    config: context.config,
    plugins: context.plugins,
    props: {
      ...options.formProps,
      ...(options.formProps?.definition ? {definition: completion.definition(options.formProps.definition)} : {}),
      __root: context._domRoot,
      type: 'form',
      attrs: options.formProps?.attrs ?? {},
      id: options.formProps?.id ?? `mnjs-formkit-form-${context.cid}`,
      __slots: {default: true, fields: true, ...Object.fromEntries(Object.keys(slots).map(name => [name, true]))},
      onSubmit: options.onSubmit ?? options.formProps?.onSubmit ?? (() => {}),
      onSubmitInvalid: options.onSubmitInvalid ?? options.formProps?.onSubmitInvalid,
      onSubmitRaw: options.onSubmitRaw ?? options.formProps?.onSubmitRaw,
    },
  });
  if (context._providerScope) {context._configScopes.set(context.node,context._providerScope);}
  context.config = context.node.config;
}

import { View, Region, DomApi } from 'marionette';
import { reset } from '@formkit/core';
import { createFormSession, hasViewEventObserver } from './form-session.mjs';
import { fieldEntries, createFieldNode, reconcile, schemaFor, validateFields } from './field-renderer.mjs';
import { diagnostics } from '../runtime/diagnostics.mjs';
import { insertNode, removeNode } from '../utils/dom-operations.mjs';
import { formKitScope } from '../runtime/provider-scope.mjs';
import { preparedDefaults, withPreparedDefaults } from '../runtime/config-scope.mjs';
import { hasStockRootConfig } from '../helpers/application-scope.mjs';
import { resolveComponentLibrary } from '../schema/component-library.mjs';
import { renderSections, destroyWithRemovalRoot } from '../schema/section-renderer.mjs';
import { createRootSlots } from '../schema/root-slots.mjs';
import { createLayoutController } from '../schema/schema-layout.mjs';
export { defaultConfig } from '../runtime/config-scope.mjs';

const sessions = new WeakMap();

const freshForms = new WeakMap();
const stockInitialPlacementMethods = ['createElement', 'setAttributes', 'createBuffer', 'appendContents', 'moveEl', 'detachEl']
  .map(name => [name, DomApi[name]]);

function hasStockSpecs(specs) {
  return specs.every(spec => {
    if (spec.onNode || spec.ref || spec.definition || spec.library || spec.sectionsSchema || spec.props?.definition ||
      spec.props?.library || spec.props?.ref || spec.attrs?.ref || spec.plugins?.length) {return false;}
    return spec.children == null || Array.isArray(spec.children) && hasStockSpecs(spec.children);
  });
}

function hasOrdinaryMarkup(element) {
  const canReact = el => el.localName.includes('-') || el.hasAttribute('is') ||
    el.shadowRoot || el.localName === 'template';
  if (canReact(element)) {return false;}
  for (const child of element.getElementsByTagName('*')) {
    if (canReact(child)) {return false;}
  }
  return true;
}

function firstPlacement(view,specs,anchor) {
  const root = freshForms.get(view);
  freshForms.delete(view);
  const Dom = view._formKitDom;
  if (!root || root !== view.el || root.localName !== 'form' || root.hasAttribute('is') || root.parentNode ||
    view._schema !== undefined || view._layoutController || view._sectionsSchema || Object.keys(view._rootSlots).length ||
    anchor !== view._fieldAnchor || anchor.parentNode !== root || specs.length < 2 || !hasStockSpecs(specs) ||
    stockInitialPlacementMethods.some(([name, method]) => Dom[name] !== method)) {return;}
  const renderer = view._rootRenderer;
  return (elements,pivot) => {
    const config = view.config?.rootConfig;
    if ((config && !hasStockRootConfig(config)) || pivot >= 0 || elements.length < 2 || elements.length !== specs.length ||
      elements.some(el => el.parentNode || el.ownerDocument !== root.ownerDocument || !hasOrdinaryMarkup(el)) ||
      view._ending || view.el !== root || root.parentNode || view._rootRenderer !== renderer ||
      view._fieldAnchor !== anchor || anchor.parentNode !== root) {return false;}
    const fragment = Dom.createBuffer();
    if (fragment.ownerDocument !== root.ownerDocument) {return false;}
    try {
      for (const el of elements) {Dom.appendContents(fragment,el);}
      // The native placement operation inserts the fragment before the anchor in one write.
      Dom.moveEl(fragment,root,anchor);
    } catch (error) {
      for (const el of elements) {
        if (el.parentNode === fragment) {
          try {Dom.detachEl(el);} catch { /* Preserve the original placement error. */ }
        }
      }
      throw error;
    }
    return true;
  };
}

const pendingFormKitSetup = new WeakMap();

function ensureFormKitSetup(view) {
  if (!pendingFormKitSetup.has(view) || view.isDestroyed()) {return;}
  const options = pendingFormKitSetup.get(view);
  pendingFormKitSetup.delete(view);
  initializeFormKit.call(view, options);
}

// Keep the legacy View's setup local so native-only consumers can omit it.
function defineFormKitView(configuration, descriptors) {
  const FormView = View.extend(configuration);
  Object.defineProperties(FormView.prototype, descriptors);
  return FormView;
}

export const FormKitView = /* @__PURE__ */ defineFormKitView({
  constructor: function FormKitViewOwner(options = {}) {
    pendingFormKitSetup.set(this, options);
    try {
      View.apply(this, arguments);
      // Required setup is independent of the consumer's lifecycle hooks.
      ensureFormKitSetup(this);
    } finally {
      pendingFormKitSetup.delete(this);
    }
  },
  tagName: 'form',
  template: false,
  _getEl() {
    // Check property presence rather than calling a consumer's el getter twice.
    const ownsRoot = !('el' in this);
    const el = View.prototype._getEl.call(this);
    if (!ownsRoot && this.Dom.hasContents(el)) {
      // Reject before Marionette starts binding UI or attaching listeners.
      const error = new TypeError('FormKitView requires an empty root element');
      error.code = 'FORMKIT_ROOT_NOT_EMPTY';
      throw error;
    }
    if (ownsRoot) {freshForms.set(this,el);}
    return el;
  },
  render() {
    if (this.isDestroyed()) {return this;}
    // Also support a consumer rendering directly from initialize().
    ensureFormKitSetup(this);
    this.triggerMethod('before:render', this);
    if (!this._isRendered) {
      this.setFields(this.specs);
      if (this._schema !== undefined) {this.setSchema(this._schema);}
    } else {
      this.node.context.refreshClasses();this._rootRenderer.refresh();
      for (const field of this.fields.values()) {field.refresh();}
    }
    this._isRendered = true; this.triggerMethod('render', this); return this;
  },
  _renderRoot() {
    this._fieldAnchor = this.el.ownerDocument.createComment('fields');insertNode(this._formKitDom,this._formKitDom.createBuffer(),this._fieldAnchor);
    this._rootRenderer = renderSections({Dom: this._formKitDom,host: this.el,schema: schemaFor(this.node,this._sectionsSchema),context: this.node.context,metrics: this[diagnostics],configScope: this._providerScope,domRoot: this._domRoot,components: resolveComponentLibrary(this.node,this.components,this.node.props.library),reuseRoot: true,slots: createRootSlots(this,this._rootSlots)});
  },
  setSectionsSchema(sectionsSchema) {
    if (this._ending || this.isDestroyed() || (sectionsSchema === undefined && this._sectionsSchema === undefined)) {return this;}
    this._sectionsSchema = sectionsSchema;
    return this._redrawRootSections();
  },
  _redrawRootSections() {
    this._layoutController?.detach();
    for (const field of this.fields.values()) {removeNode(this._formKitDom,field.el);}
    this._rootRenderer.destroy();this._renderRoot();
    reconcile(sessions.get(this).context,this.node,this.fields,this.specs,this._fieldAnchor,this.initialValues);
    this._layoutController?.place();return this;
  },
  setSlots(slots = {}) {
    if (this._ending || this.isDestroyed()) {return this;}
    const names = Object.keys(slots);
    if (names.includes('fields')) {throw new TypeError('The root fields slot is reserved');}
    this._rootSlots = slots;
    this.node.context.slots = {default: true,fields: true,...Object.fromEntries(names.map(name=>[name,true]))};
    return this._redrawRootSections();
  },
  setSchema(schema) {
    if (this._ending || this.isDestroyed()) {return this;}
    this._layoutController?.destroy();this._schema = schema;
    if (schema !== undefined) {createLayoutController({form: this,schema,data: this._schemaData,components: this.components,slots: this._schemaSlots});} else {this._setSchemaFields([]);}
    return this;
  },
  updateData(next = {}) {
    if (this._ending || this.isDestroyed()) {return this;}
    for (const key of Object.keys(this._schemaData)) {if (key !== 'values') {delete this._schemaData[key];}}
    for (const [key,value] of Object.entries(next)) {if (key !== 'values') {this._schemaData[key] = value;}}
    this._layoutController?.updateData(this._schemaData);this._rootRenderer.refresh();for (const field of this.fields.values()) {field.refresh();} return this;
  },
  createValueProjection(options) {
    return sessions.get(this).createValueProjection(options, {
      isClosed: () => this.isDestroyed(),
      whenPendingEditsSettled: fence => this.whenPendingEditsSettled(fence),
      setValues: (values, settings) => this.setValues(values, settings),
    });
  },
  observeFieldCommits(callback) { return sessions.get(this).observeFieldCommits(callback); },
  whenPendingEditsSettled(options) { return sessions.get(this).whenPendingEditsSettled(options); },
  getValues() { return sessions.get(this).values.getValues(); },
  getFormState() { return sessions.get(this).values.getFormState(); },
  setValues(values,options) { sessions.get(this).values.setValues(values,options);return this; },
  setErrors(errors,fieldErrors) { return sessions.get(this).values.setErrors(errors,fieldErrors); },
  setFields(specs) {
    return sessions.get(this).values.batch('setFields',()=>{
      if (!Array.isArray(specs)) {throw new TypeError('Fields must be an array');}
      if (this._ending || this.isDestroyed()) {validateFields(specs,this.definitions);} else {this._setFields([...specs,...this._schemaSpecs],true);}
      this._directSpecs = specs;
    });
  },
  _setSchemaFields(specs) {
    return sessions.get(this).values.batch('setFields',()=>{
      this._setFields([...this._directSpecs,...specs]);this._schemaSpecs = specs;
    });
  },
  _setFields(specs,direct = false) {
    if (this._ending || this.isDestroyed()) {return;}
    validateFields(specs,this.definitions);
    const anchor = this._layoutController?.fieldAnchor ?? this._fieldAnchor;
    const context = sessions.get(this).context;
    if (!this._isRendered && this.fields.size === 0) {
      const placeFirst = direct ? firstPlacement(this,specs,anchor) : undefined;

      context._initialNodes = new Map();
      const prepare = (parent,childSpecs,initial)=>{
        const nodes = new Map();context._initialNodes.set(parent,nodes);
        for (const [identity,spec] of fieldEntries(context,parent,childSpecs)) {const node = createFieldNode(context,parent,spec,initial);nodes.set(identity,node);if ((node.type !== 'input' && Array.isArray(spec.children ?? []))) {prepare(node,spec.children ?? [],node.value);}}
      };
      try {
        prepare(this.node,specs,this.initialValues);
        this.node.context.refreshClasses();this._rootRenderer.refresh();
        reconcile(context,this.node,this.fields,specs,anchor,this.initialValues,placeFirst);
      } finally {
        // Only unclaimed construction resources; no rollback of rendered fields.
        for (const nodes of context._initialNodes.values()) {for (const node of nodes.values()) {node.destroy();}}
        context._initialNodes = undefined;
      }
    } else {reconcile(context,this.node,this.fields,specs,anchor,this.initialValues);}
    this.specs = specs;
  },
  resetForm() { return sessions.get(this).values.batch('resetForm',()=>{if (!this._ending && !this.isDestroyed()) {reset(this.node);}}); },
  submit() {
    if (this._ending || this.isDestroyed()) {return Promise.resolve();}
    this.el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); return this.lastSubmission;
  }
}, {
  formMessages: {
    configurable: true,
    get() {return this.el.querySelector(':scope > .formkit-messages');},
  },
  _ending: {get() {return sessions.get(this)?.signal.aborted ?? false;}},
  _anonymousKeys: {get() {return sessions.get(this).context._anonymousKeys;}},
});

function initializeFormKit(options) {
  if (options.defaultConfig !== false) {options = withPreparedDefaults(options);}
  const customConfig = Object.keys(options.config ?? {}).some(key => key !== 'rootConfig') ||
    (options.config?.rootConfig && !hasStockRootConfig(options.config.rootConfig));
  if (options.defaultConfig === false || Object.keys(options.inputs ?? {}).length || options.plugins?.length ||
    Object.keys(options.components ?? {}).length || options.formProps?.definition || options.formProps?.library ||
    Object.keys(options.rules ?? {}).length || customConfig || options.icons || options.iconLoader || options.iconLoaderUrl) {
    freshForms.delete(this);
  }
  const session = createFormSession({
    el: this.el, Dom: this.Dom, cid: this.cid,
    hasListeners: hasViewEventObserver.bind(null,this),
    publish: (event, ...args) => this.triggerMethod(event, ...args),
    publishProvider: (event, ...args) => this.trigger(event, ...args),
  }, options);
  sessions.set(this, session);
  // The layout controller owns this View's outlets; the session owns the Core tree.
  const context = session.context;
  this.node = context.node;
  this.config = context.config;
  this.components = context.components;
  this.plugins = context.plugins;
  this.definitions = context.definitions;
  this.initialValues = context.initialValues;
  this[diagnostics] = context[diagnostics];
  this._formKitDom = context._formKitDom;
  this._domRoot = context._domRoot;
  this._configScopes = context._configScopes;
  this._providerScope = context._providerScope;
  this._schemaData = context._schemaData;
  this._schema = options.schema;
  this._schemaSlots = options.schemaSlots ?? {};
  this._rootSlots = options.slots ?? {};
  this._sectionsSchema = options.sectionsSchema ?? options.formProps?.sectionsSchema;
  this.fields = new Map();
  this.specs = this._directSpecs = options.fields ?? [];
  this._schemaSpecs = [];
  const submit = this.node.context.handlers.submit;
  this.node.context.handlers.submit = event => this.lastSubmission = submit(event);
  this.on('attach', session.rootAttached);
  this.on('fields:attached', session.retryFieldMounts);
  const schemaReceipt = this.node.on('schema',event=>{
    if (event.origin === this.node) {queueMicrotask(()=>{if (!this._ending) {this._redrawRootSections();}});}
  });
  const tearDown = () => {
    if (session.signal.aborted) {return;}
    this.node.off(schemaReceipt);
    session.dispose();
    this._layoutController?.[destroyWithRemovalRoot](this.el);
    this._rootRenderer?.destroy(false,this.el);
    for (const field of this.fields.values()) {field.disposeView(false,this.el);}
    for (const field of this.fields.values()) {field.disposeNodes(true);}
    this.fields.clear();
    context._anonymousKeys = new WeakMap();
    this._formKitDom.detachContents(this.el);
  };
  this.once('before:destroy', tearDown);
  this.once('destroy', tearDown);
  try {this._renderRoot();} catch (error) {try {this.destroy();} catch { /* Preserve the construction error. */ } throw error;}
}


export function mount(options = {}) {
  const { [formKitScope]: providerScope, [preparedDefaults]: prepared, defaultConfig = true, [diagnostics]: measure = false, host, fields, values = {}, classes, config, locale, onSubmit, onSubmitInvalid, onSubmitRaw, formProps, inputs, plugins, components, rules, locales, messages, sectionsSchema, theme, icons, iconLoaderUrl, iconLoader, schema, data, slots, schemaSlots } = options;
  const region = new Region({ el: host });
  const form = new FormKitView({ [formKitScope]: providerScope, [preparedDefaults]: prepared, defaultConfig, [diagnostics]: measure, fields, values, classes, config, locale, onSubmit, onSubmitInvalid, onSubmitRaw, formProps, inputs, plugins, components, rules, locales, messages, sectionsSchema, theme, icons, iconLoaderUrl, iconLoader, schema, data, slots, schemaSlots, domRoot: (typeof region.el === 'string' ? region.getEl(region.el) : region.el).getRootNode() });
  try {region.show(form);} catch (error) {form.destroy();region.destroy();throw error;}
  return { form, node: form.node, setSchema: nextSchema=>form.setSchema(nextSchema), updateData: nextData=>form.updateData(nextData), setSlots: nextSlots=>form.setSlots(nextSlots), setSectionsSchema: sections=>form.setSectionsSchema(sections), getValues: ()=>form.getValues(), createValueProjection: projectionOptions=>form.createValueProjection(projectionOptions), observeFieldCommits: callback=>form.observeFieldCommits(callback), whenPendingEditsSettled: settlementOptions=>form.whenPendingEditsSettled(settlementOptions), setValues: (nextValues,valueOptions)=>form.setValues(nextValues,valueOptions), getFormState: ()=>form.getFormState(), setErrors: (errors,fieldErrors)=>form.setErrors(errors,fieldErrors), clearErrors: ()=>form.node.clearErrors(), setFields: specs => form.setFields(specs), reset: () => form.resetForm(), submit: () => form.submit(), destroy: () => region.destroy() };
}

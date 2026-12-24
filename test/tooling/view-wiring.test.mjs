import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import inventory from '../../config/api-contracts/inventory.json' with { type: 'json' };
import plugin from '../../tools/eslint/index.mjs';

function lint(code, languageOptions = {}) {
  return new Linter().verify(code, {
    languageOptions,
    plugins: { marionette: plugin },
    rules: { 'marionette/no-unknown-view-wiring': 'error' },
  }).map(({ line, messageId }) => [line, messageId]);
}

test('checks literal event handlers and UI references at their use sites', () => {
  assert.deepEqual(lint(`
    import { View as Screen } from 'marionette';
    Screen.extend({
      ui: { save: '.save', 'item-1': 'li' },
      events: { 'click @ui.save': 'saev', 'focus @ui.item-1 @ui.svae': () => {} },
      triggers: { 'click @ui.cancel': 'cancel:requested' },
      regions: { first: '@ui.frist', second: { el: '@ui.seocnd' } },
      save() { this.getUI('svae'); }
    });
  `), [[5, 'unknownHandler'], [5, 'unknownUI'], [6, 'unknownUI'],
    [7, 'unknownUI'], [7, 'unknownUI'], [8, 'unknownUI']]);
});

test('a Region normalizer override leaves DOM selector checks active', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    View.extend({
      ui: {}, regions: { main: '@ui.external' }, normalizeUIValues: customNormalizer,
      events: { 'click @ui.missing': 'render' }
    });
  `), [[5, 'unknownUI']]);
});

test('rejects empty @ui references even when an empty key exists', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    View.extend({
      ui: { '': 'button' },
      events: { 'click @ui.': 'render' },
      triggers: { 'focus @ui.': 'selected' },
      regions: { panel: '@ui.' }
    });
  `), [[5, 'unknownUI'], [6, 'unknownUI'], [7, 'unknownUI']]);
});

test('resolves local inherited maps and handlers through aliases, class syntax and TS wrappers', () => {
  assert.deepEqual(lint(`
    import * as Mn from 'marionette';
    const Base = Mn.View.extend({
      ui: { title: 'input' }, regions: { detail: 'section' }, update() {}
    });
    class Child extends Base {
      refresh() { this.getUI('missing' as const); }
      show() {
        this.getUI('title');
        this.getChildView('detail');
        (() => this.showChildView('detial', child))();
      }
    }
    const Alias = Child;
    const view = new Alias();
    view.getRegion('detial' as string);
    new Child().getUI('titel');
  `, { parser }), [[7, 'unknownUI'], [11, 'unknownRegion'], [16, 'unknownRegion'], [17, 'unknownUI']]);
});

test('checks only handler maps, preserves function handlers and inherited framework methods', () => {
  for (const { name, callableInstanceMembers } of inventory.entrypoints[0].exports) {
    if (!['View', 'CollectionView'].includes(name)) { continue; }
    const events = Object.fromEntries(callableInstanceMembers.map(method => [method, method]));
    assert.deepEqual(lint(`
      import { ${name} } from 'marionette';
      ${name}.extend({
        events: ${JSON.stringify(events)},
        modelEvents: { change: 'renedr', sync() {} },
        collectionEvents: { add: 'udpate', remove: callback },
        stateEvents: { change: 'rende', reset: () => {} },
        childViewEvents: { select: 'slect' },
        childViewTriggers: { select: 'selected' },
        triggers: { click: 'clicked' }
      });
    `), [[5, 'unknownHandler'], [6, 'unknownHandler'], [7, 'unknownHandler'], [8, 'unknownHandler']]);
  }
});

test('checks framework handlers by View type and accepts local overrides', () => {
  assert.deepEqual(lint(`
    import { View, CollectionView } from 'marionette';
    View.extend({ events: { click: 'filter' } });
    CollectionView.extend({ events: { click: 'showChildView' } });
    View.extend({ events: { click: 'filter' }, filter() {} });
  `), [[3, 'unknownHandler'], [4, 'unknownHandler']]);
});

test('checks literal bracket calls and leaves dynamic or overridden lookups alone', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    View.extend({
      ui: { title: 'h1' }, regions: { main: 'main' },
      run() { this['getUI']('title'); this['getUI']('titel'); this['getRegion']('mian'); }
    });
    View.extend({ ui: {}, run() { this[key]('dynamic'); } });
    View.extend({ ui: {}, getUI() {}, run() { this['getUI']('custom'); } });
  `), [[5, 'unknownUI'], [5, 'unknownRegion']]);
});

test('does not combine overridden maps or diagnose a base supplied by its subclass', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    const Base = View.extend({ ui: { old: 'a' }, events: { click: 'save' } });
    Base.extend({ ui: { next: 'b' }, save() { this.getUI('old'); } });
  `), [[4, 'unknownUI']]);
});

test('abstains on dynamic declarations, runtime additions, option overrides and unknown owners', () => {
  assert.deepEqual(lint(`
    import { View, CollectionView, Application } from 'marionette';
    import Other from './other.js';
    const Base = View.extend({ preinitialize() { this.ui.extra = 'button'; } });
    Base.extend({ ui: {}, events: { 'click @ui.extra': 'render' } });
    const mixed = View.extend({ ...mixin, events: { click: 'fromMixin' } });
    View.extend({ [method]() {}, events: { click: 'computed' } });
    View.extend({
      ui() { return lookup(); }, regions: { ...regions }, events: () => events,
      triggers: { 'click @ui.dynamic': 'done' },
      run() { this.getUI('runtime'); this.showChildView('runtime', child); }
    });
    View.extend({ ui: { [key]: '.item' }, events: { 'click @ui.item': callback } });
    View.extend({ ui: { ...ui }, regions: factory(), events: { ...events, click: action } });
    View.extend({ regions: {}, run() { this.addRegion(name, el); this.showChildView('later', child); } });
    const Layout = View.extend({ regions: {} });
    const layout = new Layout();
    layout.showChildView('later', child);
    layout.addRegions(more);
    const Panel = View.extend({ ui: {}, events: { 'click @ui.action': 'render' } });
    new Panel({ ui: { action: 'button' } });
    const Augmented = View.extend({ events: { click: 'injected' } });
    Object.assign(Augmented.prototype, methods);
    View.extend({ preinitialize() { this.save = callback; }, events: { click: 'save' } });
    View.extend({ ui: {}, preinitialize() { this.ui.extra = 'a'; }, events: { 'click @ui.extra': fn } });
    View.extend({ ui: {}, preinitialize() { Object.assign(this.ui, extras); }, triggers: { 'click @ui.extra': 'x' } });
    View.extend({ getUI() {}, ui: {}, run() { this.getUI('custom'); } });
    View.extend({ regions: {}, getRegion() { return region; }, run() { this.showChildView('custom', child); } });
    class Local extends Other { events = { click: 'unknown' }; }
    class Native extends View {
      ui = {};
      static run() { this.getUI('other'); }
      run() { function nested() { this.getUI('other'); } }
    }
    function shadow(View) { View.extend({ events: { click: 'unknown' } }); }
    Application.extend({ regions: {}, run() { this.getRegion('other'); } });
    CollectionView.extend({ regions: {}, run() { this.detachChildView('child'); } });
    View.extend({ ui: {}, regions: {}, run() { this.getUI(key); this.hasRegion('optional'); } });
  `), []);
});

test('checks unrelated wiring after instance assignments and local map mutations', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    View.extend({
      preinitialize() { this.count = 0; this['save'] = callback; },
      events: { click: 'save', focus: 'saev' },
      ui: { field: 'input' }, regions: { main: 'main' },
      run() { this.el.hidden = true; this.getUI('filed'); this.getRegion('mian'); }
    });
    View.extend({
      preinitialize() { this.ui.extra = 'a'; this.regions = extra; },
      ui: {}, regions: {}, events: { 'click @ui.extra': 'absent' },
      run() { this.getRegion('dynamic'); }
    });
    View.extend({
      ui: {}, events: { click: 'injected' },
      preinitialize() { this.events = handlers; }, run() { this.getUI('miss'); }
    });
    View.extend({ preinitialize() { this[key] = callback; }, events: { click: 'unknown' } });
  `), [[5, 'unknownHandler'], [7, 'unknownUI'], [7, 'unknownRegion'], [11, 'unknownHandler'], [16, 'unknownUI']]);
});

test('skips possible bases only when used for inheritance', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    let A = View.extend({ events: { click: 'save' } });
    var B = View.extend({ events: { click: 'save' } });
    const views = { C: View.extend({ events: { click: 'save' } }) };
    views.D = View.extend({ events: { click: 'save' } });
    const E = View.extend({ events: { click: 'save' } });
    const Conditional = View.extend({ events: { click: 'save' } });
    const Fallback = View.extend({ events: { click: 'save' } });
    class Optional extends (enabled ? Conditional : Fallback || View) { save() {} }
    class One extends A { save() {} }
    B.extend({ save() {} });
    views.C.extend({ save() {} });
    class Four extends views.D { save() {} }
    class Five extends mixin(E) { save() {} }
    let F = View.extend({ events: { click: 'missing' } });
    var G = View.extend({ events: { click: 'missing' } });
    const other = { C: View.extend({ events: { click: 'missing' } }) };
  `), [[16, 'unknownHandler'], [17, 'unknownHandler'], [18, 'unknownHandler']]);
});

test('class fields arrive after construction but ui can be bound at render', () => {
  assert.deepEqual(lint(`
    import { View } from 'marionette';
    class Panel extends View {
      events = { 'click @ui.missing': 'missing' };
      regions = { content: '@ui.missing' };
      ui = { title: 'input' };
      run() { this.getRegion('unknown'); this.getUI('titel'); }
    }
    const Base = View.extend({ save() {} });
    Base.extend({ events: { click: 'save', focus: 'saev' } });
  `), [[7, 'unknownUI'], [10, 'unknownHandler']]);
});

import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setFixtures } from '../../setup/fixtures.js';
import { CollectionView } from 'marionette';
import { Behavior } from 'marionette';
import { View } from 'marionette';
import { Region } from 'marionette';
import { MarionetteError } from '@mnjs/utils';

function createAdapter() {
  return {
    key(model) { return model.id; },
    get(model, property) { return model[property]; },
    has(model, property) { return Object.hasOwn(model, property); },
    serialize(model) { return model; },
    models(source) { return source.models; },
    subscribe(source, eventName, callback, context) {
      source.listeners ||= new Map();
      const listeners = source.listeners.get(eventName) || [];
      const listener = { callback, context };
      listeners.push(listener);
      source.listeners.set(eventName, listeners);
      return () => {
        const index = listeners.indexOf(listener);
        if (index !== -1) { listeners.splice(index, 1); }
      };
    },
    observeCollection(source, notify, context) {
      source.notify = change => notify.call(context, change);
      return () => { delete source.notify; };
    }
  };
}

function emit(model, eventName, ...args) {
  for (const listener of model.listeners?.get(eventName) || []) {
    listener.callback.apply(listener.context, args);
  }
}

describe('CollectionView normalized reconciliation', function() {
  let Adapter;
  let ChildView;
  let ListView;

  beforeEach(function() {
    Adapter = createAdapter();
    ChildView = View.extend({
      template: model => model.name,
      onRender() { this.renderCount = (this.renderCount || 0) + 1; },
      onDestroy() { this.destroyCount = (this.destroyCount || 0) + 1; }
    });
    ChildView.setDataApi(Adapter);
    ListView = CollectionView.extend({ childView: ChildView });
    ListView.setDataApi(Adapter);
  });

  it('adds and removes only affected child Views', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const source = { models: [first, second] };
    const view = new ListView({ collection: source });
    view.render();
    const firstView = view.children.findByModel(first);
    const secondView = view.children.findByModel(second);
    const third = { id: 3, name: 'three' };

    source.models = [first, second, third];
    source.notify({ kind: 'update', added: [third], removed: [], updated: [] });
    const thirdView = view.children.findByModel(third);

    expect(view.children.findByModel(first)).to.equal(firstView);
    expect(view.children.findByModel(second)).to.equal(secondView);
    expect(firstView.renderCount).to.equal(1);
    expect(secondView.renderCount).to.equal(1);
    expect(thirdView.renderCount).to.equal(1);

    source.models = [first, third];
    source.notify({ kind: 'update', added: [], removed: [second], updated: [] });

    expect(firstView.isDestroyed()).toBe(false);
    expect(secondView.isDestroyed()).toBe(true);
    expect(thirdView.isDestroyed()).toBe(false);
    view.destroy();
  });

  it('keeps the added source row when a manual row with the same key is removed', function() {
    const source = { models: [] };
    const view = new ListView({ collection: source });
    view.render();
    const draft = new ChildView({ model: { id: 7, name: 'Draft' } });
    view.addChildView(draft);

    const saved = { id: 7, name: 'Saved' };
    source.models = [saved];
    source.notify({ kind: 'update', added: [saved], removed: [], updated: [] });

    expect(draft.isDestroyed()).toBe(false);
    view.removeChildView(draft);
    expect(view.el.textContent).toBe('Saved');
    expect(view.children.findByModel(saved).model).toBe(saved);
    view.destroy();
  });

  it('moves survivor elements on reorder without recreating or rendering their Views', function() {
    const models = [
      { id: 1, name: 'one' },
      { id: 2, name: 'two' },
      { id: 3, name: 'three' }
    ];
    const source = { models };
    const view = new ListView({ collection: source });
    view.render();
    const views = models.map(model => view.children.findByModel(model));
    const elements = views.map(child => child.el);

    source.models = [models[2], models[0], models[1]];
    source.notify({ kind: 'reorder' });

    expect(view.children.toArray()).to.deep.equal([views[2], views[0], views[1]]);
    expect([...view.el.children]).to.deep.equal([elements[2], elements[0], elements[1]]);
    expect(views.map(child => child.renderCount)).to.deep.equal([1, 1, 1]);

    view.destroy();
  });

  it('follows source order without an index comparator', function() {
    const models = [
      { id: 1, name: 'one' },
      { id: 2, name: 'two' },
      { id: 3, name: 'three' }
    ];
    const source = { models };
    const view = new ListView({ collection: source, viewComparator: false });
    view.render();
    const views = models.map(model => view.children.findByModel(model));
    const elements = views.map(child => child.el);

    source.models = [models[2], models[0], models[1]];
    source.notify({ kind: 'reorder' });

    expect(view.children.toArray()).to.deep.equal([views[2], views[0], views[1]]);
    expect([...view.el.children]).to.deep.equal([elements[2], elements[0], elements[1]]);
    expect(views.map(child => child.renderCount)).to.deep.equal([1, 1, 1]);

    const inserted = { id: 4, name: 'four' };
    source.models = [models[2], inserted, models[0], models[1]];
    source.notify({ kind: 'update', added: [inserted], removed: [], updated: [] });

    const insertedView = view.children.findByModel(inserted);
    expect(view.children.toArray()).to.deep.equal([
      views[2], insertedView, views[0], views[1]
    ]);
    expect([...view.el.children]).to.deep.equal([
      elements[2], insertedView.el, elements[0], elements[1]
    ]);
    expect(insertedView.renderCount).to.equal(1);
    view.destroy();
  });

  it('recreates a child View for an immutable same-key replacement', function() {
    const previous = { id: 1, name: 'before' };
    const sibling = { id: 2, name: 'sibling' };
    const current = { id: 1, name: 'after' };
    const source = { models: [previous, sibling] };
    const childHandler = vi.fn();
    const behaviorHandler = vi.fn();
    const behaviorDestroyed = vi.fn();
    const behaviors = [];
    const lifecycle = [];
    const TrackingBehavior = Behavior.extend({
      initialize() {
        this.initialModel = this.view.model;
        behaviors.push(this);
      },
      modelEvents: { changed: 'onChanged' },
      onChanged: behaviorHandler,
      onDestroy: behaviorDestroyed
    });
    const TestChild = ChildView.extend({
      behaviors: [TrackingBehavior],
      initialize() {
        this.initializedModel = this.model;
        this.optionsModel = this.options.model;
      },
      modelEvents: { changed: 'onChanged' },
      onChanged: childHandler,
      onDestroy() { lifecycle.push(`destroy:${ this.model.name }`); },
      template: model => `<input value="${ model.name }">`
    });
    TestChild.setDataApi(Adapter);
    const TestList = ListView.extend({
      childView: TestChild,
      onBeforeRemoveChild(collectionView, child) {
        lifecycle.push(`before:remove:${ child.model.name }`);
      },
      onRemoveChild(collectionView, child) {
        lifecycle.push(`remove:${ child.model.name }`);
      },
      onBeforeAddChild(collectionView, child) {
        lifecycle.push(`before:add:${ child.model.name }`);
      },
      onAddChild(collectionView, child) {
        lifecycle.push(`add:${ child.model.name }`);
      },
      viewComparator: child => child.model.name,
      viewFilter: child => child.model.name !== 'hidden'
    });
    const view = new TestList({ collection: source });
    view.render();
    document.body.appendChild(view.el);
    const previousChild = view.children.findByModel(previous);
    const previousInput = previousChild.el.querySelector('input');
    previousInput.focus();
    lifecycle.length = 0;

    source.models = [current, sibling];
    source.notify({
      kind: 'update',
      added: [],
      removed: [],
      updated: [{ previous, current }]
    });

    const currentChild = view.children.findByModel(current);
    const currentBehavior = behaviors.find(behavior => behavior.initialModel === current);
    expect(currentChild).to.not.equal(previousChild);
    expect(previousChild.isDestroyed()).toBe(true);
    expect(currentChild.model).to.equal(current);
    expect(currentChild.optionsModel).to.equal(current);
    expect(currentChild.initializedModel).to.equal(current);
    expect(currentBehavior.initialModel).to.equal(current);
    expect(behaviorDestroyed).toHaveBeenCalledTimes(1);
    expect(currentChild.renderCount).to.equal(1);
    expect(currentChild.el.querySelector('input').value).to.equal('after');
    expect(view.children.toArray().map(child => child.model)).to.deep.equal([current, sibling]);
    expect(previousInput.isConnected).toBe(false);
    expect(document.activeElement).to.not.equal(previousInput);
    expect(lifecycle).to.deep.equal([
      'before:remove:before',
      'remove:before',
      'before:add:after',
      'add:after',
      'destroy:before'
    ]);

    emit(previous, 'changed', previous);
    emit(current, 'changed', current);
    expect(childHandler).toHaveBeenCalledTimes(1);
    expect(childHandler.mock.calls.map(args => args.slice(0, 1))).toContainEqual([current]);
    expect(behaviorHandler).toHaveBeenCalledTimes(1);
    expect(behaviorHandler.mock.calls.map(args => args.slice(0, 1))).toContainEqual([current]);
    view.destroy();
  });

  it('preserves manual child order for an immutable same-key replacement', function() {
    const previous = { id: 1, name: 'before' };
    const second = { id: 2, name: 'second' };
    const third = { id: 3, name: 'third' };
    const current = { id: 1, name: 'after' };
    const source = { models: [previous, second, third] };
    const view = new ListView({ collection: source, sortWithCollection: false });
    view.render();

    source.models = [current, second, third];
    source.notify({
      kind: 'update',
      added: [],
      removed: [],
      updated: [{ previous, current }]
    });

    expect(view.children.toArray().map(child => child.model)).to.deep.equal([current, second, third]);
    expect(view.el.textContent).to.equal('aftersecondthird');
    view.destroy();
  });

  function verifyRetainedUpdate(hidden) {
    const model = { id: 1, name: 'before' };
    const source = { models: [model] };
    const Detail = View.extend({ template: () => 'detail' });
    const Row = ChildView.extend({
      template: data => `<b>${data.name}</b><input><section></section>`,
      regions: { detail: 'section' },
      modelEvents: { changed: 'render' },
      onRender() {
        ChildView.prototype.onRender.call(this);
        this.showChildView('detail', new Detail());
      }
    });
    const view = new ListView({ collection: source, childView: Row });
    const host = document.createElement('main');
    document.body.append(host);
    const region = new Region({ el: host });
    region.show(view);
    const child = view.children.first();
    const root = child.el;
    const input = root.querySelector('input');
    const detail = child.getChildView('detail');
    const destroyed = vi.fn();
    detail.on('destroy', destroyed);
    input.value = 'draft';
    if (hidden) { view.setFilter(() => false); }

    model.name = 'after';
    const notify = () => source.notify({
      kind: 'update', added: [], removed: [],
      updated: [{ previous: model, current: model }]
    });
    notify();
    expect(child.isRendered()).toBe(true);
    expect(child.renderCount).to.equal(1);
    if (hidden) { view.removeFilter(); }
    view.sort();
    view.filter();

    expect(child.el).to.equal(root);
    expect(child.renderCount).to.equal(1);
    expect(root.querySelector('input')).to.equal(input);
    expect(input.value).to.equal('draft');
    expect(child.getChildView('detail')).to.equal(detail);
    expect(detail.el.isConnected).toBe(true);
    expect(destroyed).not.toHaveBeenCalled();

    emit(model, 'changed', model);
    expect(child.renderCount).to.equal(2);
    expect(root.querySelector('b').textContent).to.equal('after');
    expect(destroyed).toHaveBeenCalledTimes(1);
    const nextDetail = child.getChildView('detail');
    const nextDestroyed = vi.fn();
    nextDetail.on('destroy', nextDestroyed);
    notify();
    expect(child.renderCount).to.equal(2);
    expect(child.getChildView('detail')).to.equal(nextDetail);
    expect(nextDetail.el.isConnected).toBe(true);

    region.destroy();
    host.remove();
    expect(destroyed).toHaveBeenCalledTimes(1);
    expect(nextDestroyed).toHaveBeenCalledTimes(1);
  }

  it('preserves rendered contents and Regions on a retained-model update', function() {
    verifyRetainedUpdate(false);
  });

  it('preserves rendered contents and Regions on a retained-model update while filtered out', function() {
    verifyRetainedUpdate(true);
  });

  it('sorts and filters retained-model updates without refreshing row contents', function() {
    const first = { id: 1, name: 'one', rank: 1, visible: true };
    const second = { id: 2, name: 'two', rank: 2, visible: true };
    const source = { models: [first, second] };
    const Row = ChildView.extend({ template: data => `<b>${data.name}</b><input>` });
    const view = new ListView({
      collection: source, childView: Row,
      viewComparator: child => child.model.rank,
      viewFilter: child => child.model.visible
    }).render();
    const firstChild = view.children.first();
    const secondChild = view.children.last();
    const input = firstChild.el.querySelector('input');
    input.value = 'draft';
    const notify = model => source.notify({
      kind: 'update', added: [], removed: [],
      updated: [{ previous: model, current: model }]
    });

    first.rank = 3;
    notify(first);
    expect(view.children.toArray()).to.deep.equal([secondChild, firstChild]);
    second.visible = false;
    notify(second);
    expect(view.children.toArray()).to.deep.equal([firstChild]);
    expect(secondChild.isDestroyed()).toBe(false);
    expect(firstChild.renderCount).to.equal(1);
    expect(secondChild.renderCount).to.equal(1);
    expect(firstChild.el.querySelector('input')).to.equal(input);
    expect(input.value).to.equal('draft');
    view.destroy();
  });

  ['removal', 'replacement'].forEach(changeType => {
    it(`keeps a managed child when a before-remove hook rejects ${ changeType }`, function() {
      const first = { id: 1, name: 'one' };
      const replacement = { id: 1, name: 'replacement' };
      const source = { models: [first] };
      const hookError = new Error('before remove failed');
      let shouldFail = true;
      const FailureList = ListView.extend({
        onBeforeRemoveChild() {
          if (!shouldFail) { return; }
          shouldFail = false;
          throw hookError;
        }
      });
      const view = new FailureList({ collection: source });
      view.render();
      const originalChild = view.children.findByModel(first);
      const isReplacement = changeType === 'replacement';

      source.models = isReplacement ? [replacement] : [];
      expect(() => source.notify({
        kind: 'update',
        added: [],
        removed: isReplacement ? [] : [first],
        updated: isReplacement ? [{ previous: first, current: replacement }] : []
      })).to.throw(hookError);

      expect(view.children.findByModel(first)).to.equal(originalChild);
      expect(originalChild.isDestroyed()).toBe(false);
      source.notify({ kind: 'reset' });
      expect(view.children.toArray().map(child => child.model))
        .to.deep.equal(isReplacement ? [replacement] : []);
      expect(originalChild.isDestroyed()).toBe(true);
      view.destroy();
    });
  });

  ['render', 'reset'].forEach(operation => {
    it(`constructs and inserts each child in order on ${operation}`, function() {
      const models = [
        { id: 1, name: 'one' },
        { id: 2, name: 'two' },
        { id: 3, name: 'three' }
      ];
      const trace = [];
      const TracedChild = ChildView.extend({
        initialize() {
          trace.push(`construct:${this.model.id}`);
        }
      });
      const source = { models: operation === 'render' ? models : [] };
      const view = new ListView({
        collection: source,
        childView: TracedChild,
        viewFilter: child => child.model.id !== 2
      });
      view.on('before:add:child', (owner, child) => {
        trace.push(`before:${child.model.id}:${owner.children.length}`);
      });
      view.on('add:child', (owner, child) => {
        trace.push(`add:${child.model.id}:${owner.children.length}`);
      });
      try {
        if (operation === 'reset') {
          view.render();
          source.models = models;
        }
        const rebuild = () => operation === 'render' ? view.render() : source.notify({ kind: 'reset' });

        rebuild();
        expect(trace).to.deep.equal([
          'construct:1', 'before:1:0', 'add:1:1',
          'construct:2', 'before:2:1', 'add:2:2',
          'construct:3', 'before:3:2', 'add:3:3'
        ]);
        expect(view.children.map(child => child.model)).to.deep.equal([models[0], models[2]]);
        expect(view.el.textContent).to.equal('onethree');
      } finally {
        view.destroy();
      }
    });
  });

  it('treats reset as destructive whole-list replacement', function() {
    const first = { id: 1, name: 'one' };
    const source = { models: [first] };
    const view = new ListView({ collection: source });
    view.render();
    const firstView = view.children.findByModel(first);
    const replacement = { id: 1, name: 'replacement' };

    source.models = [replacement];
    source.notify({ kind: 'reset' });

    expect(firstView.isDestroyed()).toBe(true);
    expect(view.children.findByModel(replacement)).to.not.equal(firstView);
    view.destroy();
  });

  it('distinguishes a repeated model from distinct models with colliding keys', function() {
    const model = { id: 1 };
    for (const [models, message] of [
      [[model, model], 'The same model appears more than once'],
      [[model, { id: 1 }], 'duplicate key "1" for distinct models']
    ]) {
      const view = new ListView({ collection: { models } });
      try {
        expect(() => view.render()).toThrow(message);
      } finally {
        view.destroy();
      }
    }
  });

  it('diagnoses duplicate, missing, and unstable keys', function() {
    const duplicate = { id: 1, name: 'duplicate' };
    expect(() => new ListView({ collection: { models: [duplicate, duplicate] } }).render())
      .to.throw(MarionetteError).and.include({ code: 'MN0039' });

    const missing = { name: 'missing' };
    expect(() => new ListView({ collection: { models: [missing] } }).render())
      .to.throw(MarionetteError).and.include({ code: 'MN0039' });

    const model = { id: 1, name: 'unstable' };
    const source = { models: [model] };
    const view = new ListView({ collection: source });
    view.render();
    model.id = 2;
    expect(() => source.notify({ kind: 'reorder' }))
      .to.throw(MarionetteError).and.include({ code: 'MN0039' });
    view.destroy();
  });

  it('uses SameValueZero when validating stable keys', function() {
    const previous = { id: -0, name: 'before' };
    const source = { models: [previous] };
    const view = new ListView({ collection: source });
    view.render();
    const previousChild = view.children.findByModel(previous);

    previous.id = 0;
    source.notify({ kind: 'reorder' });
    expect(view.children.findByModel(previous)).to.equal(previousChild);

    const current = { id: -0, name: 'after' };
    source.models = [current];
    source.notify({
      kind: 'update',
      added: [],
      removed: [],
      updated: [{ previous, current }]
    });

    expect(previousChild.isDestroyed()).toBe(true);
    expect(view.children.findByModel(current)).to.not.equal(previousChild);
    view.destroy();
  });

  Object.entries({
    removed: (view, child) => view.removeChildView(child),
    detached: (view, child) => view.detachChildView(child),
    destroyed: (view, child) => child.destroy()
  }).forEach(([state, remove]) => {
    [false, true].forEach(replace => {
      it(`ignores ${replace ? 'replacement' : 'in-place'} updates for a ${state} child`, function() {
        const previous = [{ id: 1, name: 'one' }, { id: 2, name: 'two' }];
        const source = { models: previous };
        const view = new ListView({ collection: source }).render();
        const child = view.children.first();
        const survivor = view.children.last();
        remove(view, child);
        const current = previous.map(model => replace ?
          { ...model, name: `updated ${model.name}` } : Object.assign(model, { name: `updated ${model.name}` }));
        source.models = current;

        source.notify({
          kind: 'update', added: [], removed: [],
          updated: previous.map((model, index) => ({ previous: model, current: current[index] }))
        });

        expect(view.children).to.have.lengthOf(1);
        expect(view.children.findByModel(current[0])).toBeUndefined();
        expect(view.children.first().model).to.equal(current[1]);
        expect(view.el.textContent).to.equal(replace ? 'updated two' : 'two');
        expect(view.children.first().renderCount).to.equal(1);
        expect(survivor.isDestroyed()).to.equal(replace);
        expect(child.isDestroyed()).to.equal(state !== 'detached');
        if (state === 'detached') {
          expect(child.model).to.equal(previous[0]);
          child.destroy();
        }

        view.render();
        expect(view.children).to.have.lengthOf(2);
        expect(view.children.findByModel(current[0]).model).to.equal(current[0]);
        expect(view.el.textContent).to.equal('updated oneupdated two');
        view.destroy();
      });
    });
  });

  it('recreates a same-key replacement even when its child is filtered out', function() {
    const previous = { id: 1, name: 'before' };
    const current = { id: 1, name: 'after' };
    const source = { models: [previous] };
    const FilteredList = ListView.extend({ viewFilter: () => false });
    const view = new FilteredList({ collection: source });
    const children = [];
    view.on('add:child', (collectionView, addedChild) => { children.push(addedChild); });
    view.render();
    const previousChild = children[0];

    source.models = [current];
    source.notify({
      kind: 'update',
      added: [],
      removed: [],
      updated: [{ previous, current }]
    });

    const currentChild = children[1];
    expect(previousChild.isDestroyed()).toBe(true);
    expect(currentChild).to.not.equal(previousChild);
    expect(currentChild.model).to.equal(current);
    expect(view.children.hasView(currentChild)).toBe(false);
    expect(currentChild.renderCount).toBeUndefined();
    view.destroy();
  });

  it('queues synchronous structural notifications and keeps later updates coherent', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const third = { id: 3, name: 'three' };
    const fourth = { id: 4, name: 'four' };
    const fifth = { id: 5, name: 'five' };
    const source = { models: [first] };
    const ReentrantList = ListView.extend({
      onAddChild(collectionView, child) {
        if (child.model === second) {
          source.models = [first, second, third];
          source.notify({ kind: 'update', added: [third], removed: [], updated: [] });
        } else if (child.model === third) {
          source.models = [first, second, third, fourth];
          source.notify({ kind: 'update', added: [fourth], removed: [], updated: [] });
        } else if (child.model === fourth) {
          source.models = [first, second, third, fourth, fifth];
          source.notify({ kind: 'update', added: [fifth], removed: [], updated: [] });
        }
      }
    });
    const view = new ReentrantList({ collection: source });
    view.render();

    source.models = [first, second];
    source.notify({ kind: 'update', added: [second], removed: [], updated: [] });

    expect(view.children.toArray().map(child => child.model))
      .to.deep.equal([first, second, third, fourth, fifth]);
    expect(view.el.textContent).to.equal('onetwothreefourfive');

    source.models = [second, third, fifth];
    source.notify({
      kind: 'update', added: [], removed: [first, fourth], updated: []
    });

    expect(view.children.toArray().map(child => child.model)).to.deep.equal([second, third, fifth]);
    expect(view.el.textContent).to.equal('twothreefive');
    view.destroy();
  });

  it('renders each queued notification in its captured source order', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const replacement = { id: 2, name: 'replacement' };
    const source = { models: [first] };
    const orders = [];
    const ReentrantList = ListView.extend({
      onAddChild(owner, child) {
        if (child.model !== second) { return; }
        source.models = [first, replacement];
        source.notify({ kind: 'update', added: [], removed: [],
          updated: [{ previous: second, current: replacement }] });
      }
    });
    const view = new ReentrantList({ collection: source }).render();
    view.on('render:children', owner => orders.push(owner.children.map(child => child.model)));

    source.models = [first, second];
    source.notify({ kind: 'update', added: [second], removed: [], updated: [] });

    expect(orders).to.deep.equal([[first, second], [first, replacement]]);
    expect(view.el.textContent).to.equal('onereplacement');
    view.destroy();
  });

  it('fires before:sort before changing children to the new source order', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const source = { models: [first, second] };
    const view = new ListView({ collection: source }).render();
    let before;
    view.on('before:sort', owner => { before = owner.children.map(child => child.model); });

    source.models = [second, first];
    source.notify({ kind: 'reorder' });

    expect(before).to.deep.equal([first, second]);
    expect(view.children.map(child => child.model)).to.deep.equal([second, first]);
    view.destroy();
  });

  it('keeps a reorder queued from before:sort separate from the current render', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const source = { models: [first, second] };
    const view = new ListView({ collection: source }).render();
    const orders = [];
    view.on('render:children', owner => orders.push(owner.children.map(child => child.model)));
    view.once('before:sort', () => {
      source.models = [first, second];
      source.notify({ kind: 'reorder' });
    });

    source.models = [second, first];
    source.notify({ kind: 'reorder' });

    expect(orders).to.deep.equal([[second, first], [first, second]]);
    expect(view.el.textContent).to.equal('onetwo');
    view.destroy();
  });

  it('sorts reset children from the reset snapshot when an add hook queues a reorder', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const source = { models: [] };
    const orders = [];
    const ReentrantList = ListView.extend({
      onAddChild(owner, child) {
        if (child.model !== second) { return; }
        source.models = [second, first];
        source.notify({ kind: 'reorder' });
      }
    });
    const view = new ReentrantList({ collection: source }).render();
    view.on('render:children', owner => orders.push(owner.children.map(child => child.model)));

    source.models = [first, second];
    source.notify({ kind: 'reset' });

    expect(orders).to.deep.equal([[first, second], [second, first]]);
    expect(view.el.textContent).to.equal('twoone');
    view.destroy();
  });

  [undefined, false, function(child) { return child.model.rank; }].forEach(viewComparator => {
    it(`preserves manual children and source ties with a ${typeof viewComparator} comparator`, function() {
      const first = { id: 1, rank: 0, name: 'one' };
      const second = { id: 2, rank: 0, name: 'two' };
      const manual = { id: 3, rank: 0, name: 'manual' };
      const source = { models: [first, second] };
      const view = new ListView({ collection: source, viewComparator }).render();
      const manualView = new ChildView({ model: manual });
      view.addChildView(manualView);

      source.models = [second, first];
      source.notify({ kind: 'reorder' });

      expect(view.children.map(child => child.model)).to.deep.equal(viewComparator === undefined ?
        [manual, second, first] : [second, first, manual]);
      expect(view.children.findByModel(manual)).to.equal(manualView);
      expect(manualView.renderCount).to.equal(1);

      const replacement = { id: 1, rank: 0, name: 'replacement' };
      source.models = [second, replacement];
      source.notify({ kind: 'update', added: [], removed: [],
        updated: [{ previous: first, current: replacement }] });
      expect(view.children.map(child => child.model)).to.deep.equal(viewComparator === undefined ?
        [manual, second, replacement] : [second, replacement, manual]);
      expect(view.children.findByModel(manual)).to.equal(manualView);
      expect(manualView.renderCount).to.equal(1);
      view.destroy();
    });
  });

  it('retains custom comparator ties when source ordering is disabled', function() {
    const first = { id: 1, rank: 0, name: 'one' };
    const second = { id: 2, rank: 0, name: 'two' };
    const added = { id: 3, rank: 0, name: 'three' };
    const source = { models: [first, second] };
    const view = new ListView({ collection: source, sortWithCollection: false,
      viewComparator: child => child.model.rank }).render();

    source.models = [added, second, first];
    source.notify({ kind: 'update', added: [added], removed: [], updated: [] });

    expect(view.children.map(child => child.model)).to.deep.equal([first, second, added]);
    expect(view.el.textContent).to.equal('onetwothree');
    view.destroy();
  });

  it('reconciles a same-key replacement queued from an add hook', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const replacement = { id: 2, name: 'replacement' };
    const source = { models: [first] };
    let addedChild;
    const ReentrantList = ListView.extend({
      onAddChild(collectionView, child) {
        if (child.model !== second) { return; }
        addedChild = child;
        source.models = [first, replacement];
        source.notify({
          kind: 'update',
          added: [],
          removed: [],
          updated: [{ previous: second, current: replacement }]
        });
      }
    });
    const view = new ReentrantList({ collection: source });
    view.render();

    source.models = [first, second];
    source.notify({ kind: 'update', added: [second], removed: [], updated: [] });

    const replacementChild = view.children.findByModel(replacement);
    expect(addedChild.isDestroyed()).toBe(true);
    expect(replacementChild).to.not.equal(addedChild);
    expect(view.children.toArray().map(child => child.model)).to.deep.equal([first, replacement]);
    expect(view.el.textContent).to.equal('onereplacement');
    view.destroy();
  });

  it('drops a queued structural update after reentrant destruction', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const third = { id: 3, name: 'three' };
    const source = { models: [first] };
    let thirdBuilds = 0;
    const ReentrantList = ListView.extend({
      buildChildView(model, ChildViewClass, childViewOptions) {
        if (model === third) { thirdBuilds++ }
        return CollectionView.prototype.buildChildView.call(
          this, model, ChildViewClass, childViewOptions
        );
      },
      onAddChild(collectionView, child) {
        if (child.model !== second) { return; }
        source.models = [first, second, third];
        source.notify({ kind: 'update', added: [third], removed: [], updated: [] });
        collectionView.destroy();
      }
    });
    const view = new ReentrantList({ collection: source });
    view.render();

    source.models = [first, second];
    expect(() => source.notify({
      kind: 'update', added: [second], removed: [], updated: []
    })).to.not.throw();

    expect(view.isDestroyed()).toBe(true);
    expect(thirdBuilds).to.equal(0);
    expect(view.children.length).to.equal(0);
    expect(view.el.textContent).to.equal('');
  });

  it('processes added and removed children in snapshot order', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const third = { id: 3, name: 'three' };
    const source = { models: [first] };
    const view = new ListView({ collection: source, sortWithCollection: false });
    const added = [];
    const removed = [];
    view.render();
    view.on('add:child', (owner, child) => added.push(child.model));
    view.on('remove:child', (owner, child) => removed.push(child.model));

    source.models = [third, first, second];
    source.notify({ kind: 'update', added: [second, third], removed: [], updated: [] });

    expect(added).to.deep.equal([third, second]);
    expect(view.children.toArray().map(child => child.model)).to.deep.equal([first, third, second]);
    expect(view.el.textContent).to.equal('onethreetwo');

    source.models = [second];
    source.notify({ kind: 'update', added: [], removed: [first, third], updated: [] });

    expect(removed).to.deep.equal([third, first]);
    expect(view.el.textContent).to.equal('two');
    view.destroy();
  });

  it('does not render an added child that is filtered out', function() {
    const first = { id: 1, name: 'one' };
    const hidden = { id: 2, name: 'hidden' };
    const source = { models: [first] };
    const FilteredList = ListView.extend({
      viewFilter(child) { return child.model.id === 1; }
    });
    const view = new FilteredList({ collection: source });
    let child;
    view.on('add:child', (collectionView, addedChild) => {
      if (addedChild.model === hidden) { child = addedChild; }
    });
    view.render();

    source.models = [first, hidden];
    source.notify({ kind: 'update', added: [hidden], removed: [], updated: [] });

    expect(view.children.hasView(child)).toBe(false);
    expect(child.renderCount).toBeUndefined();
    expect(view.el.textContent).to.equal('one');
    hidden.name = 'updated hidden';
    source.notify({
      kind: 'update', added: [], removed: [],
      updated: [{ previous: hidden, current: hidden }]
    });
    expect(child.renderCount).toBeUndefined();
    view.removeFilter();
    expect(child.renderCount).to.equal(1);
    expect(child.el.textContent).to.equal('updated hidden');
    view.destroy();
  });

  it('lets an overridden sort defer new children without invalidating retained children', function() {
    const model = { id: 1, name: 'before' };
    const source = { models: [model] };
    const view = new ListView({ collection: source });
    view.render();
    const child = view.children.first();
    view.sort = () => view;

    model.name = 'after';
    source.notify({
      kind: 'update',
      added: [],
      removed: [],
      updated: [{ previous: model, current: model }]
    });

    expect(child.renderCount).to.equal(1);
    expect(child.el.textContent).to.equal('before');

    const added = { id: 2, name: 'new' };
    let addedChild;
    view.on('add:child', (owner, row) => { addedChild = row; });
    source.models.push(added);
    source.notify({ kind: 'update', added: [added], removed: [], updated: [] });
    expect(addedChild.renderCount).toBeUndefined();
    view.filter();

    expect(child.renderCount).to.equal(1);
    expect(child.el.textContent).to.equal('before');
    expect(addedChild.renderCount).to.equal(1);
    child.render();
    expect(child.renderCount).to.equal(2);
    expect(child.el.textContent).to.equal('after');
    view.destroy();
  });

  Object.entries({
    defaults: {},
    filter: { viewFilter: () => true },
    comparator: { viewComparator: child => child.model.id },
    sortOverride: { sort() { return CollectionView.prototype.sort.call(this); } }
  }).forEach(([name, options]) => {
    it(`keeps survivors mounted through updates, sort, and filter with ${name}`, function() {
      const models = [{ id: 1, name: 'one' }, { id: 2, name: 'two' }];
      const source = { models };
      const InputChild = ChildView.extend({ template: () => '<input value="unchanged">' });
      const List = ListView.extend({ ...options, childView: InputChild });
      const view = new List({ collection: source }).render();
      document.body.appendChild(view.el);
      const survivor = view.children.last();
      const input = survivor.el.firstChild;
      input.focus();
      input.setSelectionRange(1, 3);
      const detach = vi.spyOn(view.Dom, 'detachEl');
      const move = vi.spyOn(view.Dom, 'moveEl');
      const render = vi.spyOn(survivor, 'render');
      const added = { id: 0, name: 'zero' };

      source.models = [added, ...models];
      source.notify({ kind: 'update', added: [added], removed: [], updated: [] });
      view.sort();
      view.filter();
      source.models = [added, models[1]];
      source.notify({ kind: 'update', added: [], removed: [models[0]], updated: [] });

      expect(document.activeElement).to.equal(input);
      expect([input.selectionStart, input.selectionEnd]).to.deep.equal([1, 3]);
      expect(render).not.toHaveBeenCalled();
      expect(detach.mock.calls.map(args => args[0])).not.toContain(survivor.el);
      expect(move.mock.calls.map(args => args[0])).not.toContain(survivor.el);
      expect([...view.el.children]).to.deep.equal([...view.children].map(child => child.el));
      view.destroy();
    });
  });

  it('reattaches a filtered child when detachHtml retains its element', function() {
    const source = { models: [{ id: 1, name: 'one' }] };
    const RetainedList = ListView.extend({ detachHtml() {} });
    const view = new RetainedList({ collection: source });
    const el = document.createElement('div');
    document.body.appendChild(el);
    const region = new Region({ el });
    region.show(view);
    const child = view.children.first();
    const attached = vi.fn();
    child.on('attach', attached);

    view.setFilter(() => false);
    expect(child.el.parentNode).to.equal(view.el);
    expect(child.isAttached()).toBe(false);

    view.removeFilter();

    expect(view.children.first()).to.equal(child);
    expect(child.isAttached()).toBe(true);
    expect(attached).toHaveBeenCalledTimes(1);
    expect(child.renderCount).to.equal(1);
    region.destroy();
    el.remove();
  });

  it('renders additions and resets with the presentation comparator disabled', function() {
    const first = { id: 1, name: 'one' };
    const second = { id: 2, name: 'two' };
    const source = { models: [first] };
    const view = new ListView({ collection: source, viewComparator: false }).render();

    source.models = [second, first];
    source.notify({ kind: 'update', added: [second], removed: [], updated: [] });
    expect(view.el.textContent).to.equal('twoone');
    const previous = [...view.children];

    source.models = [first];
    source.notify({ kind: 'reset' });
    expect(view.el.textContent).to.equal('one');
    expect(previous.every(child => child.isDestroyed())).toBe(true);
    view.destroy();
  });

  it('places a prepended child without moving a thousand survivors', function() {
    const models = Array.from({ length: 1000 }, (_, id) => ({ id, name: String(id) }));
    const source = { models };
    const view = new ListView({ collection: source }).render();
    const move = vi.spyOn(view.Dom, 'moveEl');
    const added = { id: 1000, name: 'new' };

    source.models = [added, ...models];
    source.notify({ kind: 'update', added: [added], removed: [], updated: [] });

    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls.at(0)[0]).to.equal(view.children.first().el);
    expect([...view.el.children]).to.deep.equal([...view.children].map(child => child.el));
    view.destroy();
  });

  Object.entries({
    'first to last': models => [...models.slice(1), models[0]],
    'last to first': models => [models.at(-1), ...models.slice(0, -1)],
    'two distant children': models => [models[0], models[998], ...models.slice(2, 998), models[1], models[999]]
  }).forEach(([name, reorder]) => {
    it(`moves only the selected children when reordering ${name}`, function() {
      const models = Array.from({ length: 1000 }, (_, id) => ({ id, name: String(id) }));
      const source = { models };
      const view = new ListView({ collection: source }).render();
      const children = [...view.children];
      const move = vi.spyOn(view.Dom, 'moveEl');

      source.models = reorder(models);
      source.notify({ kind: 'reorder' });

      expect(move.mock.calls.length).to.equal(name === 'two distant children' ? 2 : 1);
      expect([...view.el.children]).to.deep.equal(source.models.map(model => children[model.id].el));
      expect(children.every(child => child.renderCount === 1)).toBe(true);
      view.destroy();
    });
  });

  it('retains unmanaged contents around and between reordered children', function() {
    const models = Array.from({ length: 5 }, (_, id) => ({ id, name: String(id) }));
    const source = { models };
    const view = new ListView({ collection: source }).render();
    const header = document.createElement('header');
    const footer = document.createElement('footer');
    const control = document.createElement('input');
    const marker = document.createComment('retained');
    view.el.prepend(header);
    view.el.append(footer);
    view.children.findByIndex(2).el.after(marker, control);

    for (const order of [[1, 2, 3, 4, 0], [0, 4, 3, 2, 1], [3, 0, 2, 1, 4]]) {
      source.models = order.map(id => models[id]);
      source.notify({ kind: 'reorder' });
      expect(view.el.firstChild).to.equal(header);
      expect(view.el.lastChild).to.equal(footer);
      expect(control.parentNode).to.equal(view.el);
      expect(marker.parentNode).to.equal(view.el);
      expect([...view.el.children].filter(el => el !== header && el !== footer && el !== control))
        .to.deep.equal(source.models.map(model => view.children.findByModel(model).el));
    }
    view.destroy();
  });

  it('preserves template contents before the children when placing an addition', function() {
    const source = { models: [{ id: 1, name: 'one' }] };
    const List = ListView.extend({ template: () => '<header>Heading</header>' });
    const view = new List({ collection: source }).render();
    const header = view.el.firstChild;
    const added = { id: 2, name: 'two' };

    source.models.unshift(added);
    source.notify({ kind: 'update', added: [added], removed: [], updated: [] });

    expect(view.el.firstChild).to.equal(header);
    expect(view.el.textContent).to.equal('Headingtwoone');
    view.destroy();
  });

  it('restores focused controls and their text selection after DOM moves', function() {
    for (const control of ['input', 'button']) {
      const models = [
        { id: 1, name: 'one' },
        { id: 2, name: 'two' }
      ];
      const FocusChild = ChildView.extend({
        template: model => `<${ control }>${ model.name }</${ control }>`
      });
      FocusChild.setDataApi(Adapter);
      const FocusList = ListView.extend({ childView: FocusChild });
      const source = { models };
      const view = new FocusList({ collection: source });
      view.render();
      document.body.appendChild(view.el);
      const activeElement = view.children.first().el.querySelector(control);
      activeElement.focus();
      if (control === 'input') { activeElement.setSelectionRange(0, 0, 'forward'); }
      view.Dom = {
        ...view.Dom,
        moveEl(el, parent, before) {
          parent.insertBefore(el, before);
          activeElement.blur();
        }
      };

      source.models = [models[1], models[0]];
      source.notify({ kind: 'reorder' });

      expect(document.activeElement).to.equal(activeElement);
      if (control === 'input') {
        expect(activeElement.selectionStart).to.equal(0);
        expect(activeElement.selectionEnd).to.equal(0);
        expect(activeElement.selectionDirection).to.equal('forward');
      }
      view.destroy();
    }
  });

  it('lets an attaching child receive focus from outside the collection', function() {
    const input = document.createElement('input');
    const el = document.createElement('div');
    setFixtures(input, el);
    const FocusChild = ChildView.extend({
      template: () => '<button>Focus me</button>',
      onAttach() { this.el.firstChild.focus(); }
    });
    const source = { models: [] };
    const view = new ListView({ collection: source, childView: FocusChild });
    const region = new Region({ el });
    region.show(view);
    input.focus();

    const model = { id: 1 };
    source.models.push(model);
    source.notify({ kind: 'update', added: [model], removed: [], updated: [] });

    expect(document.activeElement).to.equal(view.children.first().el.firstChild);
    region.destroy();
  });

  it('ignores stale observer callbacks after destruction', function() {
    const source = { models: [{ id: 1, name: 'one' }] };
    let staleNotify;
    const StaleList = ListView.extend({});
    StaleList.setDataApi({
      observeCollection(collection, notify, context) {
        staleNotify = change => notify.call(context, change);
        return () => {};
      }
    });
    const view = new StaleList({ collection: source });
    view.render();
    const child = view.children.first();
    view.destroy();

    source.models = [];
    staleNotify({ kind: 'reset' });
    expect(child.destroyCount).to.equal(1);
  });

});

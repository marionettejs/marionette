import { vi, describe, it, expect } from 'vitest';
import { Collection, Model, triggerMethod } from '@mnjs/data';

describe('@mnjs/data Model', function() {
  it('initializes defaults, identity, attributes, and subclasses', function() {
    const CustomModel = Model.extend({
      defaults() { return { enabled: true }; },
      initialize(attributes, options) {
        this.initializedWith = [attributes, options];
        this.initialChanged = this.changed;
      }
    }, { category: 'custom' });
    const attributes = { id: 1, name: 'one' };
    const options = { source: 'test' };
    const model = new CustomModel(attributes, options);

    expect(model.cid).to.match(/^mnd\d+$/);
    expect(model.id).to.equal(1);
    expect(model.toObject()).to.deep.equal({ enabled: true, id: 1, name: 'one' });
    expect(model.initializedWith).to.deep.equal([attributes, options]);
    expect(model.initialChanged).to.deep.equal({});
    expect(model.changed).to.deep.equal({});
    expect(CustomModel.category).to.equal('custom');
    expect(model).to.be.instanceOf(Model);

    class FieldDefaultsModel extends Model {
      defaults = { ignoredDuringConstruction: true };
    }
    const fieldDefaults = new FieldDefaultsModel();
    expect(fieldDefaults.get('ignoredDuringConstruction')).toBeUndefined();
    expect(fieldDefaults.defaults).to.deep.equal({ ignoredDuringConstruction: true });
  });

  it('merges own enumerable properties before copying string keys into the original attribute bag', function() {
    const trace = [];
    const symbol = Symbol('extra');
    const protoValue = { safe: true };
    const options = { source: 'test' };
    let bag;
    function read(label, value) {
      trace.push(label);
      expect(Reflect.ownKeys(bag)).toEqual([]);
      return value;
    }
    const defaults = {
      2: 'default index',
      get shared() { return read('defaults:shared', 'default'); },
      get defaultOnly() { return read('defaults:only', true); },
      get [symbol]() { return read('defaults:symbol', 'default symbol'); }
    };
    Object.setPrototypeOf(defaults, { inheritedDefault: true });
    Object.defineProperty(defaults, 'hiddenDefault', { value: true });
    Object.defineProperty(defaults, '__proto__', { enumerable: true, value: { default: true } });

    const attributes = {
      1: 'input index',
      get shared() { return read('input:shared', undefined); },
      get id() { return read('input:id', 7); },
      get [symbol]() { return read('input:symbol', 'input symbol'); }
    };
    Object.setPrototypeOf(attributes, { inheritedInput: true });
    Object.defineProperty(attributes, 'hiddenInput', { value: true });
    Object.defineProperty(attributes, '__proto__', { enumerable: true, value: protoValue });

    const Custom = Model.extend({
      defaults() {
        trace.push('defaults');
        bag = this.attributes;
        return defaults;
      },
      initialize(input, initializationOptions) {
        trace.push('initialize');
        expect(this.attributes).toBe(bag);
        expect(this.id).toBe(7);
        expect(this.changed).toEqual({});
        expect(input).toBe(attributes);
        expect(initializationOptions).toBe(options);
      }
    });
    const model = new Custom(attributes, options);

    expect(trace).toEqual([
      'defaults', 'defaults:shared', 'defaults:only', 'defaults:symbol',
      'input:shared', 'input:id', 'input:symbol', 'initialize'
    ]);
    expect(Reflect.ownKeys(model.attributes)).toEqual(['1', '2', 'shared', 'defaultOnly', '__proto__', 'id']);
    expect(model.get('1')).toBe('input index');
    expect(model.get('2')).toBe('default index');
    expect(model.has('shared')).toBe(true);
    expect(model.get('shared')).toBeUndefined();
    expect(model.get('defaultOnly')).toBe(true);
    expect(model.get('__proto__')).toBe(protoValue);
    expect(Object.getPrototypeOf(model.attributes)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(model.attributes, '__proto__')).toEqual({
      value: protoValue, enumerable: true, configurable: true, writable: true
    });
    model.destroy();
  });

  it('seeds construction without invoking change hooks but notifies initialization writes', function() {
    const changed = vi.fn();
    const Seeded = Model.extend({ defaults: { enabled: true }, onChange: changed });
    const seeded = new Seeded({ id: 1 });
    expect(changed).not.toHaveBeenCalled();
    expect(seeded.toObject()).toEqual({ enabled: true, id: 1 });
    const Initialized = Seeded.extend({ initialize() { this.set('enabled', false); } });
    const initialized = new Initialized();
    expect(changed).toHaveBeenCalledTimes(1);
    seeded.destroy();
    initialized.destroy();
  });

  it('sets, unsets, clears, and resets attributes with exact change events', function() {
    const model = new Model({ id: 1, name: 'one' });
    const nameChange = vi.fn();
    const idChange = vi.fn();
    const change = vi.fn();
    model.on('change:name', nameChange);
    model.on('change:id', idChange);
    model.on('change', change);

    expect(model.set('name', 'one')).to.equal(model);
    expect(model.changed).to.deep.equal({});
    expect(change).not.toHaveBeenCalled();

    model.set({ id: 2, name: 'two' }, { source: 'set' });
    expect(model.id).to.equal(2);
    expect(nameChange).toHaveBeenCalledTimes(1);
    expect(nameChange.mock.calls.map(args => args.slice(0, 2))).toContainEqual([model, 'two']);
    expect(idChange).toHaveBeenCalledTimes(1);
    expect(idChange.mock.calls.map(args => args.slice(0, 2))).toContainEqual([model, 2]);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls.at(0)[1]).to.deep.include({ source: 'set' });
    expect(change.mock.calls.at(0)[1].previous).to.deep.equal({ id: 1, name: 'one' });

    model.unset('name');
    expect(model.has('name')).toBe(false);
    model.clear();
    expect(model.toObject()).to.deep.equal({});
    model.reset({ id: 3 });
    expect(model.toObject()).to.deep.equal({ id: 3 });
  });

  it('treats missing mutation keys and attributes as no-ops', function() {
    const model = new Model({ id: 1 });
    const constructionChange = model.changed;

    expect(model.set(null)).to.equal(model);
    expect(model.changed).to.deep.equal({});
    expect(model.changed).to.not.equal(constructionChange);
    model.set('name', 'one');
    const nameChange = model.changed;
    expect(model.unset(null)).to.equal(model);
    expect(model.changed).to.deep.equal({});
    expect(model.changed).to.not.equal(nameChange);
    expect(model.unset('missing')).to.equal(model);
    expect(model.get('missing')).toBeUndefined();
    expect(model.reset({ id: 1 })).to.equal(model);
  });

  it('distinguishes own undefined values from absent values', function() {
    const model = new Model({ present: undefined });

    expect(model.has('present')).toBe(true);
    expect(model.get('present')).toBeUndefined();
    expect(model.has('absent')).toBe(false);
  });

  it('accepts whitespace keys as ordinary own properties', function() {
    const model = new Model();
    const all = vi.fn();
    model.on('all', all);

    expect(model.set('  ', 'value')).to.equal(model);
    expect(model.has('  ')).toBe(true);
    expect(model.get('  ')).to.equal('value');
    expect(model.changed).to.deep.equal({ '  ': 'value' });
    expect(model.toObject()).to.deep.equal({ '  ': 'value' });
    expect(all.mock.calls.map(args => args[0])).toEqual(['change:  ', 'change']);
    model.destroy();
  });

  it('preserves absence separately from own undefined in change snapshots', function() {
    const model = new Model();
    const changes = [];
    model.on('change', (changedModel, options) => changes.push(options));

    model.set('value', undefined);
    model.set('value', 'present');

    expect(Object.hasOwn(changes[0].changed, 'value')).toBe(true);
    expect(Object.hasOwn(changes[0].previous, 'value')).toBe(false);
    expect(Object.hasOwn(changes[1].previous, 'value')).toBe(true);
    expect(changes[1].previous.value).toBeUndefined();
  });

  it('notifies every mutation even when options contain obsolete silent metadata', function() {
    const model = new Model({ name: 'one' });
    const change = vi.fn();
    model.on('change', change);
    model.on('change:name', change);

    model.set('name', 'two', { silent: true });
    model.unset('name', { silent: true });
    model.reset({ name: 'three' }, { silent: true });
    model.clear({ silent: true });

    expect(change).toHaveBeenCalledTimes(8);
    model.destroy();
  });

  it('treats null mutation options as no options', function() {
    const model = new Model({ first: 1 });

    expect(model.set({ second: 2 }, null)).to.equal(model);
    expect(model.set('third', 3, null)).to.equal(model);
    expect(model.unset('first', null)).to.equal(model);
    expect(model.reset({ fourth: 4 }, null)).to.equal(model);
    expect(model.clear(null)).to.equal(model);
    expect(model.toObject()).to.deep.equal({});
  });

  it('completes nested writes synchronously as independent changes', function() {
    const model = new Model({ first: 0, second: 0 });
    const changes = [];
    model.on('change:first', () => {
      changes.push(['first', model.get('first'), model.get('second')]);
      model.set('second', 2);
    });
    model.on('change:second', () => {
      changes.push(['second', model.get('first'), model.get('second')]);
    });
    model.on('change', (changedModel, options) => {
      changes.push(['change', Object.keys(options.changed)]);
      expect(model.changed).to.deep.equal({ second: 2 });
    });

    model.set('first', 1);

    expect(changes).to.deep.equal([
      ['first', 1, 0],
      ['second', 1, 2],
      ['change', ['second']],
      ['change', ['first']]
    ]);
  });

  it('keeps collection lookup current when a member id changes', function() {
    const model = new Model({ id: 1 });
    const first = new Collection([model]);
    const second = new Collection([model]);

    model.set('id', 2);
    expect(first.get(1)).toBeUndefined();
    expect(first.get(2)).to.equal(model);
    expect(second.get(2)).to.equal(model);
    model.unset('id');
    expect(first.get(2)).toBeUndefined();
    expect(first.get(model.cid)).to.equal(model);
    first.destroy();
    second.destroy();
    expect(model.isDestroyed()).toBe(false);
  });

  it('copies an own __proto__ attribute without changing object prototypes', function() {
    const attributes = { name: 'safe' };
    const value = { polluted: true };
    Object.defineProperty(attributes, '__proto__', { enumerable: true, value });

    const model = new Model(attributes);
    const serialized = model.toObject();

    expect(Object.getPrototypeOf(model.attributes)).to.equal(Object.prototype);
    expect(Object.getPrototypeOf(serialized)).to.equal(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(serialized, '__proto__').value).to.equal(value);
    serialized.name = 'changed';
    expect(model.get('name')).to.equal('safe');
  });

  it('supports event maps, contexts, once, all, removal, and triggerMethod', function() {
    const model = new Model();
    const context = { calls: 0 };
    const handler = function() { this.calls++; };
    const once = vi.fn();
    const all = vi.fn();
    const onSave = vi.fn().mockReturnValue('saved');
    model.onSave = onSave;

    model.on({ first: handler, second: handler }, context);
    model.once('first', once);
    model.on('all', all);
    model.trigger('first', 'value');
    model.trigger('second', 'value');
    model.trigger('first');
    expect(context.calls).to.equal(3);
    expect(once).toHaveBeenCalledTimes(1);
    expect(once.mock.calls.map(args => args.slice(0, 1))).toContainEqual(['value']);
    expect(all.mock.calls.map(args => args.slice(0, 2))).toContainEqual(['first', 'value']);

    model.off({ first: handler, second: handler }, context);
    model.trigger('first');
    model.trigger('second');
    expect(context.calls).to.equal(3);
    expect(triggerMethod.call(model, 'save', 1)).to.equal('saved');
    expect(onSave.mock.calls.map(args => args.slice(0, 1))).toContainEqual([1]);
  });

  it('destroys once after notifying observers', function() {
    const model = new Model();
    const destroy = vi.fn();
    model.on('destroy', destroy);

    expect(model.destroy({ source: 'test' })).to.equal(model);
    const finalChange = model.changed;
    expect(model.destroy()).to.equal(model);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(destroy.mock.calls.map(args => args.slice(0, 2))).toContainEqual([model, { source: 'test' }]);
    expect(model.isDestroyed()).toBe(true);
    expect(model.set('ignored', true)).to.equal(model);
    expect(model.set(null)).to.equal(model);
    expect(model.changed).to.equal(finalChange);
    expect(model.has('ignored')).toBe(false);
  });

  it('does not evaluate defaults when resetting a destroyed model', function() {
    const defaults = vi.fn().mockReturnValue({ ready: false });
    const StatefulModel = Model.extend({ defaults });
    const model = new StatefulModel();

    model.destroy();
    expect(model.reset()).to.equal(model);
    expect(defaults).toHaveBeenCalledTimes(1);
  });

});

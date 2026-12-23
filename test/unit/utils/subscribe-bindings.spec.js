import { describe, expect, it, vi } from 'vitest';
import { DataApi, Events, MnObject } from 'marionette';

describe('owner state subscriptions', () => {
  it('binds named and direct handlers and releases every subscription', () => {
    const source = Object.assign({}, Events);
    const named = vi.fn();
    const direct = vi.fn();
    const Owner = MnObject.extend({
      createState() { return source; },
      onChange: named,
      stateEvents: { 'change reset': 'onChange', reset: 'onChange', custom: direct }
    });
    Owner.setStateApi({ subscribe: DataApi.subscribe });
    const owner = new Owner();
    source.trigger('change');
    expect(named).not.toHaveBeenCalled();
    source.trigger('change reset', 1);
    source.trigger('reset', 2);
    source.trigger('custom', 3);
    expect(named.mock.calls).toEqual([[1], [2]]);
    expect(named.mock.contexts.every(context => context === owner)).toBe(true);
    expect(direct).toHaveBeenCalledExactlyOnceWith(3);
    expect(direct.mock.contexts[0] === owner).toBe(true);
    owner.destroy();
    source.trigger('change reset');
    source.trigger('reset');
    source.trigger('custom');
    expect(named).toHaveBeenCalledTimes(2);
    expect(direct).toHaveBeenCalledTimes(1);
  });

  it('resolves all named handlers before subscribing and releases them in map order', () => {
    const source = {};
    const first = vi.fn();
    const second = vi.fn();
    const replacement = vi.fn();
    const registered = [];
    const released = [];
    const Owner = MnObject.extend({
      stateEvents: { first: 'onFirst', 'second event': 'onSecond' },
      onFirst: first,
      onSecond: second
    });
    Owner.setStateApi({
      subscribe(state, name, callback, context) {
        registered.push([state, name, callback, context]);
        if (name === 'first') { context.onSecond = replacement; }
        return () => released.push(name);
      }
    });
    const owner = new Owner({ state: source });

    try {
      expect(registered).toEqual([
        [source, 'first', first, owner],
        [source, 'second event', second, owner]
      ]);
    } finally {
      owner.destroy();
    }

    expect(released).toEqual(['first', 'second event']);
  });

  it('rejects a later invalid handler before creating any subscription', () => {
    const subscribe = vi.fn();
    const Owner = MnObject.extend({
      stateEvents: { first() {}, second: 'missing' }
    });
    Owner.setStateApi({ subscribe });

    expect(() => new Owner({ state: {} })).toThrow('The handler "missing" for "second" must resolve to a function.');
    expect(subscribe).not.toHaveBeenCalled();
  });
});

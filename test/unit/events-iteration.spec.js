import { vi, describe, it, expect } from 'vitest';
import { Events as EventsMixin } from '@mnjs/utils';

function createEmitter() {
  return Object.assign({}, EventsMixin);
}

describe('Events owned iteration', function() {
  describe('#trigger', function() {
    it('snapshots handler-array length and lazily reads each index', function() {
      const emitter = createEmitter();
      const calls = [];
      const late = () => calls.push('late');

      emitter.on('event', () => {
        calls.push('first');
        emitter.on('event', late);
      });
      emitter.on('event', () => calls.push('second'));

      emitter.trigger('event');
      expect(calls).to.deep.equal(['first', 'second']);

      calls.length = 0;
      emitter.trigger('event');
      expect(calls).to.deep.equal(['first', 'second', 'late']);
    });

  });

  describe('native relationship ownership', function() {
    it('selectively stops tracked subscriptions without removing direct callbacks with identical filters', function() {
      const source = createEmitter();
      const listener = createEmitter();
      const other = createEmitter();
      const callback = vi.fn();
      const direct = vi.fn();
      source.on('change', callback, listener);
      source.on('other', direct, listener);
      listener.listenTo(source, { change: callback, other: callback });
      other.listenTo(source, 'change', callback);
      listener.stopListening(source, 'change', callback);
      source.trigger('change');
      expect(callback.mock.contexts).toEqual([listener, other]);
      listener.stopListening(source);
      source.trigger('other');
      expect(direct).toHaveBeenCalledExactlyOnceWith();
      expect(callback).toHaveBeenCalledTimes(2);
      source.trigger('change');
      expect(callback.mock.contexts).toEqual([listener, other, listener, other]);
      source.off('change', callback, listener);
      source.trigger('change');
      expect(callback.mock.contexts.at(-1)).toBe(other);
      expect(callback).toHaveBeenCalledTimes(5);
      other.stopListening();
    });

    it('preserves direct once and tracked-once cancellation across sources', function() {
      const listener = createEmitter();
      const sources = [createEmitter(), createEmitter()];
      const callback = vi.fn();
      for (const source of sources) {
        source.once('event', callback, listener);
        listener.listenToOnce(source, 'event', callback);
      }
      listener.stopListening();
      for (const source of sources) {
        source.trigger('event');
        source.trigger('event');
      }
      expect(callback.mock.contexts).toEqual([listener, listener]);
    });

    it('does not fall back to context matching after the first map filter removes the last tracked callback', function() {
      const source = createEmitter();
      const listener = createEmitter();
      const callback = vi.fn();
      source.on('direct', callback, listener);
      listener.listenTo(source, 'tracked', callback);
      listener.stopListening(source, { tracked: callback, direct: callback });
      source.trigger('tracked');
      source.trigger('direct');
      expect(callback.mock.contexts).toEqual([listener]);
    });

    it('retains direct off matching for native tracked and ordinary callbacks', function() {
      const source = createEmitter();
      const listener = createEmitter();
      const callback = vi.fn();
      source.on('event', callback, listener);
      listener.listenTo(source, 'event', callback);
      source.off('event', callback, listener);
      source.trigger('event');
      expect(callback).not.toHaveBeenCalled();
      listener.stopListening(source);
      listener.listenTo(source, 'event', callback);
      source.trigger('event');
      expect(callback).toHaveBeenCalledTimes(1);
      listener.stopListening(source);
    });
  });

  describe('interop ordering', function() {
    it('calls external on and off with documented arguments', function() {
      const calls = [];
      const callbacks = {};
      const listener = createEmitter();
      const target = createEmitter();
      const callback = function() {};
      target.on = function(name, receivedCallback, context) {
        calls.push(['on', this, ...arguments]);
        callbacks[name] = { callback: receivedCallback, context };

      };
      target.off = function(name, receivedCallback, context) {
        calls.push(['off', this, ...arguments]);
        expect(callbacks[name]).to.eql({
          callback: receivedCallback,
          context,
        });
        delete callbacks[name];

      };

      expect(listener.listenTo(target, 'event', callback)).to.equal(listener);

      expect(listener.stopListening(target, 'event', callback)).to.equal(listener);

      expect(callbacks).to.eql({});

      expect(calls).to.deep.equal([
        ['on', target, 'event', callback, listener],
        ['off', target, 'event', callback, listener]
      ]);
    });

    for (const ownRegistry of [false, true]) {
      it(`stops callbacks from a delegated native emitter with own registry: ${ownRegistry}`, function() {
        const listener = createEmitter();
        const bus = createEmitter();
        const facade = ownRegistry ? createEmitter() : {};
        const unrelated = vi.fn();
        if (ownRegistry) { facade.on('event', unrelated, listener); }
        facade.on = bus.on.bind(bus);
        facade.off = vi.fn(bus.off.bind(bus));
        const callback = vi.fn();
        listener.listenTo(facade, 'event', callback);
        listener.stopListening(facade, 'event', callback);
        bus.trigger('event');
        expect(callback).not.toHaveBeenCalled();
        expect(facade.off).toHaveBeenCalledExactlyOnceWith('event', callback, listener);
        listener.listenTo(facade, 'event', callback);
        listener.stopListening(facade);
        bus.trigger('event');
        expect(callback).not.toHaveBeenCalled();
        expect(facade.off).toHaveBeenCalledTimes(2);
        if (ownRegistry) {
          facade.trigger('event');
          expect(unrelated).toHaveBeenCalledExactlyOnceWith();
        }
      });
    }

    it('uses a native source’s public off override to remove a wrapped callback', function() {
      const listener = createEmitter();
      const source = createEmitter();
      const on = source.on;
      const off = source.off;
      const wrapped = new Map();
      source.on = function(name, callback, context) {
        const forward = function(...args) { return callback.apply(this, args); };
        wrapped.set(callback, forward);
        return on.call(this, name, forward, context);
      };
      source.off = vi.fn(function(name, callback, context) {
        const forward = wrapped.get(callback);
        wrapped.delete(callback);
        return off.call(this, name, forward, context);
      });
      const callback = vi.fn();
      listener.listenTo(source, 'event', callback);
      source.trigger('event', 'before');
      listener.stopListening(source, 'event', callback);
      source.trigger('event', 'after');
      expect(callback).toHaveBeenCalledExactlyOnceWith('before');
      expect(source.off).toHaveBeenCalledExactlyOnceWith('event', callback, listener);
      expect(wrapped.size).toBe(0);
    });

    it('cancels external once callbacks by their original function reference', function() {
      const listener = createEmitter();
      const handlers = [];
      const target = {
        on(name, callback, context) { handlers.push({ name, callback, context }); },
        off: vi.fn(function(name, callback, context) {
          for (let i = handlers.length - 1; i >= 0; i--) {
            const handler = handlers[i];
            if ((name == null || name === handler.name) && (!callback || callback === handler.callback) && context === handler.context) {
              handlers.splice(i, 1);
            }
          }
        }),
        trigger(name) {
          for (const handler of handlers.slice()) {
            if (handler.name === name) { handler.callback.call(handler.context); }
          }
        },
      };
      const callback = vi.fn();
      const other = vi.fn();
      listener.listenToOnce(target, { first: callback, second: callback });
      listener.listenToOnce(target, 'first', callback);
      listener.listenTo(target, 'first', callback);
      target.on('first', callback, listener);
      listener.listenTo(target, 'other', other);
      listener.stopListening(target, 'missing', callback);
      expect(target.off).toHaveBeenCalledExactlyOnceWith('missing', callback, listener);
      target.off.mockClear();
      listener.stopListening(target, { first: callback });
      target.trigger('first');
      expect(callback).not.toHaveBeenCalled();
      target.trigger('second');
      target.trigger('second');
      expect(callback).toHaveBeenCalledExactlyOnceWith();
      expect(callback.mock.contexts).toEqual([listener]);

      listener.listenToOnce(target, { first: callback, second: callback });
      const wrappers = handlers.filter(handler => handler.name !== 'other');
      // A callback registered directly with this context retains external off behavior.
      target.on('third', callback, listener);
      target.off.mockClear();
      listener.stopListening(undefined, undefined, callback);
      expect(target.off.mock.calls).toEqual([
        [undefined, callback, listener],
        ...wrappers.map(handler => [handler.name, handler.callback, listener]),
      ]);
      target.trigger('third');
      target.trigger('first');
      target.trigger('second');
      expect(callback).toHaveBeenCalledTimes(1);
      target.trigger('other');
      expect(other).toHaveBeenCalledExactlyOnceWith();
      listener.stopListening(target);
      expect(handlers).toHaveLength(0);
      target.off.mockClear();
      listener.stopListening(target);
      expect(target.off).not.toHaveBeenCalled();
    });

    it('does not retain a source when no callbacks were registered', function() {
      const listener = createEmitter();
      const target = { on: vi.fn(), off: vi.fn() };
      listener.listenTo(target, {});
      listener.listenToOnce(target, {});
      listener.listenTo(target, 'event');
      expect(target.on).not.toHaveBeenCalled();
      listener.stopListening(target);
      expect(target.off).not.toHaveBeenCalled();

      const callback = vi.fn();
      listener.listenTo(target, 'event', callback);
      listener.listenTo(target, {});
      listener.listenToOnce(target, {});
      listener.stopListening(target, 'event', callback);
      expect(target.off).toHaveBeenCalledExactlyOnceWith('event', callback, listener);
    });

    it('removes only the selected external event before final cleanup', function() {
      const listener = createEmitter();
      const target = { on: vi.fn(), off: vi.fn() };
      const callback = vi.fn();
      listener.listenTo(target, { first: callback, second: callback });
      listener.stopListening(target, 'first', callback);
      expect(target.off).toHaveBeenCalledExactlyOnceWith('first', callback, listener);
      listener.stopListening(target, 'second', callback);
      expect(target.off).toHaveBeenCalledTimes(2);
      expect(target.off.mock.calls[1]).toEqual(['second', callback, listener]);
      listener.stopListening(target);
      expect(target.off).toHaveBeenCalledTimes(2);
    });
  });
});

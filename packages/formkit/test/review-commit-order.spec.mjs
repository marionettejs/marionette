import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './fixtures/native-form-consumer.mjs';
const owners = [];
afterEach(() => { for (const owner of owners.splice(0)) {owner.destroy();} document.body.replaceChildren();vi.useRealTimers(); });
function open(options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const result = openForm({ attachFormKit }, { Region, View }, { host, ...options });
  owners.push(result.region);return { ...result, host };
}
it('keeps commit facts in Core order when capture itself reads a reentrant value', async() => {
  const { kit, owner } = open();owner.showChildView('fields', kit.field({ name: 'answer', defaultValue: 'A' }));
  const node = kit.node.at('answer'), facts = [];kit.observeFieldCommits(fact => facts.push(fact));
  let armed = false;
  node.on('commitRaw', event => {if (event.payload instanceof Map) {armed = true;}});
  const payload = new Map([['entry', Object.defineProperty({}, 'read', { enumerable: true, get() {
    if (armed) {armed = false;node.input('B', false);} return 1;
  } })]]);
  node.input(payload, false);await kit.whenPendingEditsSettled();
  node.input('C', false);await kit.whenPendingEditsSettled();
  expect(facts.map(fact => fact.value instanceof Map ? 'Map' : fact.value)).toEqual(['Map', 'B', 'C']);
  expect(facts.map(fact => fact.previous instanceof Map ? 'Map' : fact.previous)).toEqual(['A', 'Map', 'B']);
});

it('rejects a pending fence when a fact observer throws after queuing another edit', async() => {
  const { kit, owner } = open();owner.showChildView('fields', kit.field({ name: 'answer', defaultValue: 'A' }));
  const node = kit.node.at('answer'), failure = new Error('Observer rejected fact');
  vi.useFakeTimers({ toFake: ['queueMicrotask'] });
  kit.observeFieldCommits(fact => {if (fact.value === 'first') {node.input('second', false);throw failure;}});
  let outcome = 'pending';
  const waiting = kit.whenPendingEditsSettled().then(() => {outcome = 'settled';}, error => {outcome = error;});
  node.input('first', false);
  expect(() => vi.runAllTicks()).toThrow(failure);
  await Promise.resolve();expect(outcome).toBe(failure);await waiting;
  const healthy = [];kit.observeFieldCommits(fact => healthy.push(fact.value));
  node.input('third', false);const next = kit.whenPendingEditsSettled();vi.runAllTicks();await next;
  expect(healthy).toEqual(['third']);
});

import { expect, it } from 'vitest';
import { createMarionette } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { testHost, testResource } from './fixtures/test-resources.mjs';

function setup() {
  const runtime = createMarionette();
  const { View, Region } = runtime;
  const view = testResource(new View({
    tagName: 'form',
    template: () => '<div class="first"></div><div class="second"></div>',
    regions: { first: '.first', second: '.second' },
  }));
  const form = attachFormKit(view, { runtime });
  testResource(new Region({ el: testHost() })).show(view);
  return { View, form, view };
}

it('identifies the existing field in its nested scope, then releases and reuses the name', () => {
  const { form, view } = setup();
  const discharge = form.group('discharge');
  const plan = discharge.group('plan');
  const other = discharge.group('other');
  view.showChildView('first', plan.field({ name: 'reason', label: 'First', id: 'first-reason', defaultValue: 'Kept' }));
  const first = plan.node.children[0];
  const sibling = testResource(other.field({ name: 'reason' }));
  sibling.render();
  const existingSibling = other.node.children[0];
  const rejected = testResource(plan.field({ name: 'reason', label: 'Competing' }));
  const mountRejected = () => view.showChildView('second', rejected);
  let error;
  try { mountRejected(); } catch (caught) { error = caught; }
  expect(error instanceof TypeError).toBe(true);
  expect(error.message).toBe('Duplicate name "discharge.plan.reason": already used by a field "First" (#first-reason). Reuse or release the first declaration, or choose another name.');
  view.getRegion('second').empty();
  rejected.destroy();
  expect(plan.node.children).toHaveLength(1);
  expect(plan.node.children[0] === first).toBe(true);
  expect(other.node.children).toHaveLength(1);
  expect(other.node.children[0] === existingSibling).toBe(true);
  expect(form.getValues().discharge.plan.reason).toBe('Kept');
  view.getRegion('first').empty();
  view.showChildView('second', plan.field({ name: 'reason', defaultValue: 'Replacement' }));
  expect(plan.node.children).toHaveLength(1);
  expect(plan.node.children[0] === first).toBe(false);
  expect(form.getValues().discharge.plan.reason).toBe('Replacement');
});

it('identifies a duplicate nested group and permits reuse after its owner is destroyed', () => {
  const { form, View } = setup();
  const parent = form.group('discharge');
  const owner = testResource(new View());
  const first = parent.group('plan', { owner });
  expect(() => parent.group('plan')).toThrow(new TypeError('Duplicate name "discharge.plan": already used by a group. Reuse or release the first declaration, or choose another name.'));
  expect(parent.node.children).toEqual([first.node]);
  owner.destroy();
  const replacement = parent.group('plan');
  expect(parent.node.children).toEqual([replacement.node]);
  expect(replacement.node).not.toBe(first.node);
});

it('identifies a duplicate row key in its list and preserves release and reuse', () => {
  const { form, View } = setup();
  const list = form.group('discharge').list('tasks');
  const firstOwner = testResource(new View());
  const secondOwner = testResource(new View());
  const first = list.row(firstOwner, 'follow-up');
  expect(() => list.row(secondOwner, 'follow-up')).toThrow(new Error('Duplicate form row key "follow-up" in list "discharge.tasks": already used at index 0. Empty or destroy the first row owner, or use another key.'));
  expect(list.node.children).toEqual([first.node]);
  firstOwner.destroy();
  const replacement = list.row(secondOwner, 'follow-up');
  expect(list.node.children).toEqual([replacement.node]);
  expect(replacement.node).not.toBe(first.node);
});

it('reports an ownerless group as the existing declaration even when a field conflicts', () => {
  const { form, view } = setup();
  const parent = form.group('discharge');
  const group = parent.group('plan');
  const message = 'Duplicate name "discharge.plan": already used by a group. Reuse or release the first declaration, or choose another name.';
  expect(() => parent.group('plan')).toThrow(new TypeError(message));
  const rejected = testResource(parent.field({ name: 'plan' }));
  expect(() => view.showChildView('first', rejected)).toThrow(new TypeError(message));
  view.getRegion('first').empty();
  rejected.destroy();
  expect(parent.node.children).toEqual([group.node]);
});

it('locates the default model-key collision by its current list index without coercing the model', () => {
  const { form, View } = setup();
  const list = form.group('discharge').list('tasks');
  const model = { [Symbol.toPrimitive]() { throw new Error('The model is a key, not a string'); } };
  const prefix = testResource(new View());
  const first = testResource(new View({ model }));
  const second = testResource(new View({ model }));
  list.row(prefix, 'prefix');
  const retained = list.row(first);
  expect(() => list.row(second)).toThrow(new Error('Duplicate form row key (model or object) in list "discharge.tasks": already used at index 1. Empty or destroy the first row owner, or use another key.'));
  prefix.destroy();
  expect(() => list.row(second)).toThrow(new Error('Duplicate form row key (model or object) in list "discharge.tasks": already used at index 0. Empty or destroy the first row owner, or use another key.'));
  expect(list.node.children).toEqual([retained.node]);
});

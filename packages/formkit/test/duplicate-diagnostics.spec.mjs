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
  expect(error.message).toBe('Duplicate field "discharge.plan.reason": already declared "First" (#first-reason). Empty or destroy the first owner, or use another name.');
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
  expect(() => parent.group('plan')).toThrow(new TypeError(`Duplicate group "discharge.plan": already declared (#${first.node.props.id}). Empty or destroy the first owner, or use another name.`));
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
  expect(() => list.row(secondOwner, 'follow-up')).toThrow(new Error(`Duplicate form row key "follow-up" in list "discharge.tasks": already declared (#${first.node.props.id}). Empty or destroy the first row owner, or use another key.`));
  expect(list.node.children).toEqual([first.node]);
  firstOwner.destroy();
  const replacement = list.row(secondOwner, 'follow-up');
  expect(list.node.children).toEqual([replacement.node]);
  expect(replacement.node).not.toBe(first.node);
});

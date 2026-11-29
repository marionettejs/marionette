import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './fixtures/native-form-consumer.mjs';
import { renderSections } from '../src/schema/section-renderer.mjs';

const sectionsSchema = {
  label: {children: [
    {$el: 'strong', children: '$attrs.probe.name || "None"'},
    {$el: 'span', children: '$_value || "Empty"'},
    {$el: 'small', children: '$attrs.probe.describe().text'},
    {$el: 'button', attrs: {type: 'button', onClick: '$attrs.probe.click || undefined'}, children: 'Test receiver'},
  ]},
};

function createAnswer(probe, mode) {
  const host = document.body.appendChild(document.createElement('main'));
  const {kit, owner, region} = openForm({attachFormKit}, {Region, View}, {host, values: {answer: 'Initial'}});
  const spec = {name: 'answer', label: 'Answer', attrs: {probe}, sectionsSchema};
  const child = owner.showChildView('fields', mode === 'schema' ? kit.schema({$formkit: 'text', ...spec}) : kit.field(spec));
  return {
    host, kit, child,
    destroy() {region.destroy();host.remove();},
  };
}

it('keeps field expressions, method receivers and reset local to their native form', async() => {
  const clicks = [];
  const probe = name => ({
    name,
    click() {clicks.push(this.name);},
    describe() {return {text: 'Describe ' + this.name};},
  });
  const left = createAnswer(probe('Left'), 'field');
  const right = createAnswer(probe('Right'), 'schema');
  const expressions = host => [...host.querySelectorAll('label strong,label span,label small')].map(el => el.textContent);
  try {
    expect(expressions(left.host)).toEqual(['Left', 'Initial', 'Describe Left']);
    expect(expressions(right.host)).toEqual(['Right', 'Initial', 'Describe Right']);
    left.host.querySelector('button').click();
    right.host.querySelector('button').click();

    const node = left.kit.node.at('answer'), input = left.host.querySelector('input');
    left.child.updateField({attrs: {probe: probe('Updated')}});
    left.kit.setValues({answer: 'Edited'});
    await left.kit.whenPendingEditsSettled();
    left.host.querySelector('button').click();
    expect(clicks).toEqual(['Left', 'Right', 'Updated']);
    expect(expressions(left.host)).toEqual(['Updated', 'Edited', 'Describe Updated']);
    expect(expressions(right.host)).toEqual(['Right', 'Initial', 'Describe Right']);
    left.kit.reset();
    await left.kit.whenPendingEditsSettled();
    expect(expressions(left.host)).toEqual(['Updated', 'Initial', 'Describe Updated']);
    expect(left.kit.node.at('answer')).toBe(node);
    expect(left.host.querySelector('input')).toBe(input);

    left.destroy();
    expect(left.kit.node.children).toHaveLength(0);
    right.kit.setValues({answer: 'Still live'});
    await right.kit.whenPendingEditsSettled();
    expect(expressions(right.host)).toEqual(['Right', 'Still live', 'Describe Right']);
  } finally {left.destroy();right.destroy();}
});

it('uses separate token bags for reentrant reads of one pooled expression', () => {
  const programs = new Map(), calls = [];
  const schema = {$el: 'output', children: '$record.first && $record.second'};
  const outerHost = document.createElement('div'), innerHost = document.createElement('div');
  const error = new Error('token getter failed');
  const inner = renderSections({host: innerHost, schema, programs, context: {
    record: {first: true, get second() {calls.push('inner');return 'Inner';}},
  }});
  let armed = false, shouldThrow = false, reads = 0, failureReads = 0;
  const outer = renderSections({host: outerHost, schema, programs, context: {
    record: {
      get first() {
        if (armed && ++reads === 2) {inner.refresh();}
        return true;
      },
      get second() {if (shouldThrow && ++failureReads === 2) {throw error;} calls.push('outer');return 'Outer';},
    },
  }});
  try {
    armed = true;
    calls.length = 0;
    outer.refresh();
    expect(calls).toEqual(['outer', 'inner', 'inner', 'outer']);
    expect(innerHost.textContent).toBe('Inner');
    expect(outerHost.textContent).toBe('Outer');

    shouldThrow = true;
    expect(() => outer.refresh()).toThrow(error);
    expect(failureReads).toBe(2); // Snapshot succeeds; the compiler's live getter throws.
    inner.refresh();
    expect(innerHost.textContent).toBe('Inner');
    shouldThrow = false;
    outer.refresh();
    expect(outerHost.textContent).toBe('Outer');
  } finally {outer.destroy();inner.destroy();}
  expect(outerHost.childNodes).toHaveLength(0);
  expect(innerHost.childNodes).toHaveLength(0);
});

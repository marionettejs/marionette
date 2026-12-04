import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openTestForm } from './fixtures/test-resources.mjs';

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
  const {kit, owner, region} = openTestForm({attachFormKit}, {Region, View}, {host, values: {answer: 'Initial'}});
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

it('keeps reentrant expression reads local to their public component outlets', () => {
  const host = document.createElement('main');
  const { kit, owner, region } = openTestForm({ attachFormKit }, { Region, View }, { host, components: {
    Outlets({ host: target, renderSlot }) {
      inner = renderSlot('body', target, null, { record: innerRecord });
      outer = renderSlot('body', target, null, { record: outerRecord });
    },
  } });
  let inner, outer, armed = false;
  const innerRecord = { first: true, second: 'Inner' };
  const outerRecord = {
    get first() {
      if (armed) { armed = false; inner.update({ record: innerRecord }); }
      return true;
    },
    second: 'Outer',
  };
  try {
    owner.showChildView('fields', kit.schema({ $cmp: 'Outlets', slots: {
      body: { $el: 'output', children: '$record.first && $record.second' },
    } }));
    armed = true;
    outer.update({ record: outerRecord });
    expect([...host.querySelectorAll('output')].map(el => el.textContent)).toEqual(['Inner', 'Outer']);
  } finally { region.destroy(); }
  expect(host.childNodes).toHaveLength(0);
});

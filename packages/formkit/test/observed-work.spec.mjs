import { afterEach, expect, it } from 'vitest';
import { attachFormKit } from '@mnjs/formkit';
import { Region, View } from 'marionette';

const forms = [];
afterEach(() => {
  for (const form of forms.splice(0)) {form.destroy();}
  document.body.replaceChildren();
});

it('keeps state current before a listener subscribes', () => {
  const { view, form } = eventOwner();
  form.setValues({ answer: 'changed without observers' });
  form.setErrors(['Example'], {});
  expect(form.getValues()).toEqual({ answer: 'changed without observers' });
  expect(form.getFormState().errors).toEqual(['Example']);
  const states = [];
  view.on('form:state', state => states.push(state));
  form.setErrors([], {});
  expect(states.at(-1).errors).toEqual([]);
  expect(form.getFormState().errors).toEqual([]);
});

function eventOwner() {
  const region = new Region({ el: document.body.appendChild(document.createElement('main')) });
  forms.push(region);
  const view = new View({ tagName: 'form', template: () => '<div class="answer"></div><div class="schema"></div><div class="extra"></div>',
    regions: { answer: '.answer', schema: '.schema', extra: '.extra' } });
  const form = attachFormKit(view);
  region.show(view);
  view.showChildView('answer', form.field({ name: 'answer' }));
  return { view, form };
}

it('rejects further event writes once a native View begins releasing its children', () => {
  const { view, form } = eventOwner();
  const changes = [];
  let before, after;
  form.setValues({ answer: 'last save' });
  view.on('form:change', values => changes.push(values));
  view.on('before:destroy', () => {
    before = form.getValues();
    form.setValues({ answer: 'too late' });
    after = form.getValues();
  });
  view.destroy();
  expect(before).toEqual({ answer: 'last save' });
  expect(after).toEqual(before);
  expect(changes).toEqual([]);
});

it('notifies late hooks and listeners in dispatch order', () => {
  const { view, form } = eventOwner();
  const events = [];
  view.once('form:change', values => {
    events.push(values.answer);
    view.onFormState = () => events.push('method');
    view.once('form:state', () => events.push('event'));
  });
  view.on('all', name => {
    if (name === 'form:state') {events.push('all');}
  });
  form.setValues({ answer: 'first' });
  form.setValues({ answer: 'second' });
  expect(events).toEqual(['first', 'method', 'event', 'all', 'method', 'all']);
});

it('rejects duplicate siblings across direct and schema Regions without disturbing the live draft', async() => {
  const { view, form } = eventOwner();
  view.showChildView('schema', form.schema([{ $formkit: 'text', name: 'schemaField' }]));
  const answer = form.node.at('answer');
  const input = view.getChildView('answer').el.querySelector('input');
  input.focus();
  input.value = 'typed draft';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.setSelectionRange(1, 5);
  const duplicate = form.field({ name: 'schemaField' });
  try {
    expect(() => view.showChildView('extra', duplicate)).toThrow(/Duplicate name "schemaField": already used by a field/);
    expect(form.node.at('answer')).toBe(answer);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 5]);
    await form.whenPendingEditsSettled();
    expect(form.getValues().answer).toBe('typed draft');
    expect(form.node.children).toHaveLength(2);
  } finally { duplicate.destroy(); }
});

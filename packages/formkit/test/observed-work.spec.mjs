import { diagnostics, metricsOf } from './diagnostics.mjs';
import { afterEach, expect, it } from 'vitest';
import { attachFormKit, FormKitView } from '@mnjs/formkit';
import { Region, View } from 'marionette';

const forms = [];
function formWith(options = {}) {
  const form = new FormKitView({ fields: [{ name: 'answer' }], [diagnostics]: true, ...options });
  forms.push(form);
  document.body.append(form.render().el);
  return form;
}
afterEach(() => {
  for (const form of forms.splice(0)) {form.destroy();}
  document.body.replaceChildren();
});

it('does not compute form-state notifications with no subscriber', async() => {
  const form = formWith();
  const before = metricsOf(form).stateEvents;
  await form.node.at('answer').input('changed', false);
  form.setErrors(['Example'], {});
  expect(metricsOf(form).stateEvents - before).toBe(0);
  expect(form.getFormState().errors).toEqual(['Example']);
});

function eventOwner(mode) {
  if (mode === 'legacy') {
    const view = formWith();
    return { view, form: view };
  }
  const region = new Region({ el: document.body.appendChild(document.createElement('main')) });
  forms.push(region);
  const view = new View({ tagName: 'form', template: () => '<div class="answer"></div>', regions: { answer: '.answer' } });
  const form = attachFormKit(view);
  region.show(view);
  view.showChildView('answer', form.field({ name: 'answer' }));
  return { view, form };
}

it('rejects further event writes once a native View begins releasing its children', () => {
  const { view, form } = eventOwner('native');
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

it.each(['native', 'legacy'])('notifies late %s hooks and listeners in dispatch order', mode => {
  const { view, form } = eventOwner(mode);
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

it('rejects non-array fields and collisions with retained schema before replacing nodes', () => {
  const form = formWith({ schema: [{ $formkit: 'text', name: 'schemaField' }] });
  const answer = form.node.at('answer');
  expect(() => form.setFields(new Set([{ name: 'extra' }]))).toThrow(TypeError);
  expect(() => form.setFields([{ name: 'schemaField' }])).toThrow(/Unique sibling names/);
  expect(() => form.setFields([{ type: 'group', name: 'g', children: [{ name: 'same' }, { name: 'same' }] }])).toThrow(/Unique sibling names/);
  form.setFields([{ name: 'answer', label: 'Updated' }, { name: 'extra' }]);
  expect(form.node.at('answer')).toBe(answer);
  expect(form.node.at('extra')).toBeTruthy();
  expect(form.node.at('schemaField')).toBeTruthy();
});

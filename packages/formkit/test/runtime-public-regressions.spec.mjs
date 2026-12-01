import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { createMessage } from '@formkit/core';

const cleanup = [];
afterEach(() => {for (const close of cleanup.splice(0).reverse()) {close();}});
function open(options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const root = new Region({el: host});
  const owner = new View({tagName: 'form', template: () => '<div class="fields"></div>', regions: {fields: '.fields'}});
  const form = attachFormKit(owner, options);
  root.show(owner);
  cleanup.push(() => {root.destroy();host.remove();});
  return {host, owner, form, show: child => owner.showChildView('fields', child)};
}
const tick = async() => {for (let i = 0; i < 15; i++) {await Promise.resolve();}};

it.each(['reset', 'revert'])('restores the live input after an immediate synchronous %s', async(action) => {
  const {host, form, show} = open({values: {answer: 'Original'}});
  show(form.field({name: 'answer', config: {delay: 1000}}));
  const input = host.querySelector('input');
  input.value = 'Pending';input.dispatchEvent(new Event('input', {bubbles: true}));
  if (action === 'reset') {form.reset();} else {form.node.at('answer').input('Original', false);}
  await tick();
  expect(input.value).toBe('Original');
  expect(form.getValues()).toEqual({answer: 'Original'});
});

it('keeps tracking nested call results through successive changes', async() => {
  const {host, form, show} = open({values: {answer: 'first'}});
  show(form.schema([
    {$formkit: 'text', name: 'answer'},
    {$formkit: 'text', name: 'result', label: '$wrap($values.answer).label'},
    {$el: 'output', children: '$wrap($values.answer).label'},
  ], {data: {wrap: value => ({label: value})}}));
  for (const answer of ['second', 'third', 'fourth']) {
    form.setValues({answer});await tick();
    expect(form.node.at('result').props.label).toBe(answer);
    expect(host.querySelector('output').textContent).toBe(answer);
  }
});

it.each([undefined, 'live'])('guards ordinary async submit and preserves %s behavior', async(submitBehavior) => {
  const finishes = [];
  const onSubmit = vi.fn(() => new Promise(resolve => {finishes.push(resolve);}));
  const {owner, form} = open({onSubmit, formProps: {submitBehavior}});
  const submissions = [];
  owner.el.addEventListener('submit', event => submissions.push(form.submit(event)));
  const submit = () => owner.el.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
  submit();await tick();submit();await tick();
  expect(onSubmit).toHaveBeenCalledTimes(submitBehavior === 'live' ? 2 : 1);
  finishes.forEach(finish => finish());await Promise.all(submissions);
});

it('does not report field or form changes for initial registration', async() => {
  const onChange = vi.fn(), onInput = vi.fn(), onUpdateModelValue = vi.fn();
  const {owner, form, show} = open();
  const changed = vi.fn();owner.on('form:change', changed);
  show(form.field({name: 'answer', value: 'Initial', onChange, onInput, onUpdateModelValue}));
  await tick();
  expect(changed).not.toHaveBeenCalled();expect(onChange).not.toHaveBeenCalled();
  expect(onInput).not.toHaveBeenCalled();expect(onUpdateModelValue).not.toHaveBeenCalled();
  form.node.at('answer').input('Edited', false);await tick();
  expect(changed).toHaveBeenCalledTimes(1);expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenLastCalledWith('Edited', form.node.at('answer'));
});

it('delivers attrs.onChange the native event', async() => {
  const onChange = vi.fn();
  const {host, form, show} = open();
  show(form.field({name: 'answer', config: {delay: 0}, attrs: {onChange}}));
  const input = host.querySelector('input');
  input.value = 'Changed';input.dispatchEvent(new Event('input', {bubbles: true}));
  const event = new Event('change', {bubbles: true});input.dispatchEvent(event);
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  expect(onChange).toHaveBeenCalledWith(event);
  await form.whenPendingEditsSettled();expect(form.getValues().answer).toBe('Changed');
});

it('replaces only errors owned by setErrors', () => {
  const {form} = open();
  form.node.store.set(createMessage({key: 'declaration', type: 'error', value: 'Declaration error', meta: {source: 'prop'}}));
  form.setErrors(['Save error']);
  expect(form.getFormState().errors).toEqual(expect.arrayContaining(['Declaration error', 'Save error']));
  form.setErrors();expect(form.getFormState().errors).toEqual(['Declaration error']);
});

it.each(['setErrors', 'reset'])('clears pending unmounted field errors through %s', async(method) => {
  const {form, show} = open();
  form.setErrors([], {future: ['Stale server error']});
  form[method]();
  show(form.field({name: 'future'}));await tick();
  expect(Object.values(form.node.at('future').context.messages).map(message => message.value)).not.toContain('Stale server error');
});

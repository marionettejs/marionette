import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openTestForm, testHost } from './fixtures/test-resources.mjs';

function open(options = {}) {
  const host = testHost();
  const { kit, owner } = openTestForm({ attachFormKit }, { Region, View }, { host, ...options });
  return { host, form: kit, show: (child, region = 'fields') => owner.showChildView(region, child) };
}

it.each([true, false])('bounds field projection with a prefilled channel = %s and observes the next edit', async(prefilled) => {
  const { form, show } = open({ values: prefilled ? { channel: 'mail' } : {} });
  let passes = 0;
  const probe = { get help() { passes++; return 'Contact details'; } };
  show(form.schema([
    { $formkit: 'text', name: 'channel', defaultValue: 'mail' },
    { $formkit: 'text', name: 'contact', label: '$values.channel', help: '$probe.help' },
    ...Array.from({ length: 20 }, (_, i) => ({ $formkit: 'text', name: 'extra' + i })),
  ], { data: { probe } }));
  expect(passes).toBeGreaterThan(0);
  expect(passes).toBeLessThanOrEqual(prefilled ? 2 : 3);
  await form.whenPendingEditsSettled();
  const contact = form.node.at('contact');
  expect(contact.props.label).toBe('mail');
  const previousPasses = passes;
  await form.node.at('channel').input('phone', false);
  await form.whenPendingEditsSettled();
  expect(form.node.at('contact')).toBe(contact);
  expect(contact.props.label).toBe('phone');
  expect(passes - previousPasses).toBe(1);
});

it('keeps acquisition edits in order and submits the required field immediately', async() => {
  const save = vi.fn(), invalid = vi.fn();
  const { form, show, host } = open({
    values: { channel: ' PHONE ' }, onSubmit: save, onSubmitInvalid: invalid,
  });
  const facts = [];
  form.observeFieldCommits(fact => facts.push(fact));
  show(form.schema([
    { $formkit: 'text', name: 'channel', onNode(node) {
      node.input('PHONE', false);
      node.input('phone', false);
    } },
    { $formkit: 'text', name: 'reason', if: '$values.channel', label: '$values.channel',
      defaultValue: 'Follow-up', validation: 'required' },
  ]));
  const channel = form.node.at('channel');
  expect(channel.value).toBe('phone');
  expect(form.node.at('reason').props.label).toBe(' PHONE ');
  await form.submit(new Event('submit', { cancelable: true }));
  expect(save).toHaveBeenCalledExactlyOnceWith({ channel: 'phone', reason: 'Follow-up' }, form.node);
  expect(invalid).not.toHaveBeenCalled();
  expect(form.node.at('reason').props.label).toBe('phone');
  expect(host.querySelector('[name="reason"]').value).toBe('Follow-up');
  const edits = facts.filter(fact => fact.node === channel && fact.previous !== fact.value);
  expect(edits.map(fact => [fact.previous, fact.value])).toEqual([[' PHONE ', 'PHONE'], ['PHONE', 'phone']]);
  expect(edits[0].generation).toBe(edits[1].generation);
});

it('discovers a scoped dependency after a default changes the active expression', async() => {
  const { form, show } = open({ values: { remote: 'From root' } });
  const local = form.group('local', { ignore: true, defaultValue: { status: 'Local' } });
  show(local.schema([
    { $formkit: 'text', name: 'labelled', label: { if: '$value.useLocal', then: '$value.status', else: '$values.remote' } },
    { $formkit: 'text', name: 'status' },
    { $formkit: 'checkbox', name: 'useLocal', defaultValue: true },
  ]));
  const field = local.node.at('labelled');
  expect(field.props.label).toBe('From root');
  await form.whenPendingEditsSettled();
  expect(field.props.label).toBe('Local');
  await local.node.at('status').input('Updated', false);
  expect(field.props.label).toBe('Updated');
  await local.node.at('useLocal').input(false, false);
  expect(field.props.label).toBe('From root');
  form.setValues({ remote: 'New root' });
  await form.whenPendingEditsSettled();
  expect(field.props.label).toBe('New root');
  expect(form.getValues()).toEqual({ remote: 'New root' });
});

it('rejects a conditional duplicate during acquisition and cleans up before replacement', async() => {
  const { form, show } = open({ values: { gate: '' } });
  const gone = vi.fn();
  const bad = form.schema([
    { $formkit: 'text', name: 'gate', onNode(node) {
      node.on('destroyed', gone);
      node.input('yes', false);
    } },
    { $formkit: 'text', name: 'gate', if: '$values.gate' },
    { $formkit: 'text', name: 'later' },
  ]);
  expect(() => show(bad)).toThrow(/Duplicate active schema field: gate/);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(form.node.at('gate')).toBeUndefined();
  show(form.schema([{ $formkit: 'text', name: 'gate' }]));
  const replacement = form.node.at('gate');
  await Promise.resolve();
  expect(form.node.at('gate')).toBe(replacement);
  expect(bad.el.childNodes).toHaveLength(0);
  expect(form.node.at('later')).toBeUndefined();
});

it.each([false, true])('applies a modeled amount before a sibling mounted by onNode takes its default (grouped = %s)', async(grouped) => {
  const payload = values => grouped ? { billing: values } : values;
  const path = grouped ? '$values.billing' : '$values';
  const isPlus = `${path}.plan == "plus"`;
  const save = vi.fn();
  const { form, host, show } = open({
    values: payload({ plan: 'basic', amount: '10' }), onSubmit: save,
    template: () => '<div data-fields></div><div data-extra></div>',
    regions: { fields: '[data-fields]', extra: '[data-extra]' },
  });
  const scope = grouped ? form.group('billing') : form;
  show(scope.schema([
    { $formkit: 'text', name: 'plan' },
    { $formkit: 'text', name: 'amount', modelValue: { if: isPlus, then: '20', else: '10' },
      onNode() {
        show(form.schema([
          { $formkit: 'text', name: 'deposit', if: isPlus, defaultValue: `${path}.amount` },
        ]), 'extra');
      } },
  ]));
  await form.whenPendingEditsSettled();
  const plan = host.querySelector('[name="plan"]');
  plan.value = 'plus';
  plan.dispatchEvent(new Event('input', { bubbles: true }));
  await form.submit(new Event('submit', { cancelable: true }));
  expect(save).toHaveBeenCalledExactlyOnceWith({ ...payload({ plan: 'plus', amount: '20' }), deposit: '20' }, form.node);
});

import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { inputs } from '@formkit/inputs';
import { es } from '@formkit/i18n';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './fixtures/native-form-consumer.mjs';
const owners = [];
afterEach(() => {for (const region of owners.splice(0)) {region.destroy();} document.body.replaceChildren();});
function open(options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const result = openForm({ attachFormKit }, { Region, View }, { host, ...options });
  owners.push(result.region);return { ...result, host };
}
it('reports a rejected LazyProvider configuration on its owning View', async() => {
  const { kit, owner, host } = open();
  const failure = new Error('Rejected provider config'), errors = vi.fn();
  owner.on('provider:error', errors);
  owner.showChildView('fields', kit.schema({ $cmp: 'FormKitLazyProvider', props: {
    config: () => {throw failure;},
  }, children: { $formkit: 'text', name: 'answer' } }));
  await vi.waitFor(() => expect(errors).toHaveBeenCalled());
  expect(errors.mock.calls[0][0]).toBe(failure);
  expect(host.querySelector('input')).toBeNull();
});
it('reloads direct LazyProvider config for subsequent descendants while retaining existing fields', async() => {
  const { kit, owner, host } = open();
  const ready = vi.fn();owner.on('provider:ready', ready);
  const fragment = owner.showChildView('fields', kit.schema({ $cmp: 'FormKitLazyProvider',
    props: { config: '$settings' }, children: { if: '$shown', then: { $formkit: 'text', name: 'answer' } },
  }, { data: { settings: { config: { delay: 11 } }, shown: true } }));
  await vi.waitFor(() => expect(kit.node.at('answer')?.config.delay).toBe(11));
  const input = host.querySelector('input'), next = { config: { delay: 22 } };
  fragment.updateData({ settings: next, shown: true });
  await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(2));
  expect(host.querySelector('input')).toBe(input);
  fragment.updateData({ settings: next, shown: false });
  expect(kit.node.at('answer')).toBeUndefined();
  fragment.updateData({ settings: next, shown: true });
  await vi.waitFor(() => expect(kit.node.at('answer')?.config.delay).toBe(22));
  expect(host.querySelectorAll('input')).toHaveLength(1);
});
it.each([false, true])('applies locale inside Provider config with explicit Core config precedence=%s', async explicit => {
  const { kit, owner, host } = open({ locales: { es } });
  owner.showChildView('fields', kit.schema({ $cmp: 'FormKitProvider', props: {
    config: { locale: 'es', ...(explicit ? { config: { locale: 'en' } } : {}) },
  }, children: { $formkit: 'text', name: 'answer', label: 'Dato', validation: 'required', validationVisibility: 'live' } }));
  await vi.waitFor(() => expect(host.textContent).toContain(explicit ? 'is required' : es.validation.required({ name: 'Dato' })));
  expect(kit.node.at('answer').config.locale).toBe(explicit ? 'en' : 'es');
});
it('releases a failed field name reservation so a healthy replacement can mount', () => {
  const { kit, owner, host } = open();
  const failure = new Error('Rejected field plugin');
  const broken = kit.field({ name: 'answer', plugins: [() => {throw failure;}] });
  expect(() => owner.showChildView('fields', broken)).toThrow(failure);
  broken.destroy();
  owner.showChildView('fields', kit.field({ name: 'answer', defaultValue: 'Ready' }));
  expect(host.querySelector('input').value).toBe('Ready');
  expect(kit.getValues()).toEqual({ answer: 'Ready' });
});
it('retains an aliased custom type when only its declared label changes', async() => {
  const { kit, owner, host } = open({ inputs: { customNote: { ...inputs.text, forceTypeProp: 'text' } } });
  const fragment = owner.showChildView('fields', kit.schema({ $formkit: 'customNote', name: 'answer', label: '$label' }, { data: { label: 'First' } }));
  const node = kit.node.at('answer'), input = host.querySelector('input');
  kit.setValues({ answer: 'Kept answer' });
  fragment.updateData({ label: 'Second' });
  expect(kit.node.at('answer')).toBe(node);
  expect(host.querySelector('input')).toBe(input);
  await vi.waitFor(() => expect(host.querySelector('label').textContent).toBe('Second'));
  expect(kit.getValues()).toEqual({ answer: 'Kept answer' });
});

it.each([{ name: undefined }, { name: 'ignored', ignore: true }])('preserves the Core error without a claimed sibling name %j', spec => {
  const { kit, owner } = open();
  const failure = new Error('Original construction error');
  const broken = kit.field({ ...spec, plugins: [() => {throw failure;}] });
  expect(() => owner.showChildView('fields', broken)).toThrow(failure);
  broken.destroy();
});

import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './fixtures/native-form-consumer.mjs';
const owners = [];
afterEach(() => { for (const owner of owners.splice(0)) {owner.destroy();} document.body.replaceChildren(); });
function show(schema, data = {}, options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const { kit, owner, region } = openForm({ attachFormKit }, { Region, View }, { host, ...options });
  owners.push(region);
  const fragment = owner.showChildView('fields', kit.schema(schema, { data }));
  return { kit, owner, fragment, host };
}
it.each([false, '$visible'])('matches Core and DOM for a false native field condition %s and its else', async condition => {
  const { kit, fragment, host } = show({ $formkit: 'text', name: 'yes', if: condition,
    else: { $formkit: 'text', name: 'no' } }, { visible: false });
  expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['no']);
  expect(Object.keys(kit.getValues())).toEqual(['no']);
  if (typeof condition === 'string') {
    fragment.updateData({ visible: true });
    expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['yes']);
    expect(Object.keys(kit.getValues())).toEqual(['yes']);
  }
});
it('clears removed declared props and config while preserving the input and inherited configuration', async() => {
  const { kit, fragment, host } = show({ $formkit: 'text', name: 'answer', bind: '$extra' }, {
    extra: { validationLabel: 'Custom', config: { delay: 7 } },
  }, { config: { delay: 23 } });
  const node = kit.node.at('answer'), input = host.querySelector('input');
  expect(node.props.validationLabel).toBe('Custom');
  expect(node.config.delay).toBe(7);
  fragment.updateData({ extra: {} });
  expect(node.props.validationLabel).toBeUndefined();
  expect(node.config.delay).toBe(23);
  expect(host.querySelector('input')).toBe(input);
});
it('removes authored named slot content and releases its component while keeping its input', () => {
  let disposed = 0;
  const { kit, owner, host } = show([], {}, { components: { Help({ host: target }) {
    target.textContent = 'Owned help'; return { destroy() {disposed++;} };
  } } });
  const field = kit.field({ name: 'answer', help: 'Default help', sectionsSchema: { help: { $el: 'div', if: true, children: '$slots.help' } }, children: { help: { $cmp: 'Help' } } });
  owner.showChildView('fields', field);
  const input = host.querySelector('input');
  expect(host.textContent).toContain('Owned help');
  field.updateField({ children: {} });
  expect(host.textContent).not.toContain('Owned help');
  expect(disposed).toBe(1);
  expect(host.querySelector('input')).toBe(input);
});
it('preserves non-enumerable loop children', () => {
  const loop = { $el: 'p', for: ['item', '$items'] };
  Object.defineProperty(loop, 'children', { value: '$item' });
  const { host } = show(loop, { items: ['x', 'y'] });
  expect([...host.querySelectorAll('p')].map(el => el.textContent)).toEqual(['x', 'y']);
});
it('does not replay a synchronously rejected duplicate-key projection', async() => {
  const { fragment, kit } = show([
    { $formkit: 'text', key: '$left' }, { $formkit: 'text', key: '$right' },
  ], { left: 'a', right: 'b' });
  await Promise.resolve();
  expect(() => fragment.updateData({ left: 'a', right: 'a' })).toThrow(/Unique sibling field keys/);
  await Promise.resolve();
  fragment.updateData({ left: 'a', right: 'b' });
  expect(kit.node.children).toHaveLength(2);
});
it('keeps a newly read Core dependency after an invalid projection is corrected', async() => {
  const { kit, fragment, host } = show({ if: '$enabled', then: {
    if: '$values.channel == "phone"', then: { $formkit: '$kind', name: 'answer' },
  } }, { enabled: false, kind: 'text' }, { values: { channel: 'phone' } });
  expect(() => fragment.updateData({ enabled: true, kind: 9 })).toThrow(/resolved type/);
  fragment.updateData({ enabled: true, kind: 'text' });
  expect(kit.node.at('answer')).toBeDefined();
  kit.setValues({ channel: 'mail' });
  await vi.waitFor(() => expect(kit.node.at('answer')).toBeUndefined());
  expect(host.querySelector('input')).toBeNull();
});

it('redraws changed getter-backed named content without replacing its input', () => {
  const { kit, owner, host } = show([]);
  let label = 'First';
  const content = { $el: 'strong' };
  Object.defineProperty(content, 'children', { get: () => label });
  const field = owner.showChildView('fields', kit.field({ name: 'answer', help: 'Help', children: { help: content } }));
  const input = host.querySelector('input');
  expect(host.querySelector('strong').textContent).toBe('First');
  label = 'Second';
  const nextContent = Object.create(Object.getPrototypeOf(content), Object.getOwnPropertyDescriptors(content));
  field.updateField({ children: { help: nextContent } });
  expect(host.querySelector('strong').textContent).toBe('Second');
  expect(host.querySelector('input')).toBe(input);
});
it.each(['dom', 'field'])('masks an inherited loop control in the %s projection', kind => {
  const schema = Object.assign(Object.create({ for: ['item', '$items'] }), kind === 'dom' ?
    { $el: 'p', children: '$item' } : { $formkit: 'text', name: '$item' });
  const { kit, host } = show(schema, { items: ['x', 'y'] });
  if (kind === 'dom') {expect([...host.querySelectorAll('p')].map(el => el.textContent)).toEqual(['x', 'y']);} else {expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['x', 'y']);expect(Object.keys(kit.getValues())).toEqual(['x', 'y']);}
});
it('keeps an own native condition authoritative over inherited if and else controls', () => {
  const schema = Object.assign(Object.create({ if: '$outer', else: { $formkit: 'text', name: 'inherited' } }), {
    $formkit: 'text', name: 'primary', if: '$visible', else: { $formkit: 'text', name: 'fallback' },
  });
  const { kit, host, fragment } = show(schema, { visible: true, outer: false });
  expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['primary']);
  fragment.updateData({ visible: false, outer: true });
  expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['fallback']);
  expect(Object.keys(kit.getValues())).toEqual(['fallback']);
});
it('keeps an inherited else branch available when the authored native condition is false', () => {
  const schema = Object.assign(Object.create({ else: { $formkit: 'text', name: 'fallback' } }), {
    $formkit: 'text', name: 'primary', if: false,
  });
  const { kit, host } = show(schema);
  expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['fallback']);
  expect(Object.keys(kit.getValues())).toEqual(['fallback']);
});

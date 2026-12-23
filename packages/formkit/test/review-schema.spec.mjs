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
  const { fragment, kit, host } = show([
    { $formkit: '$kind', key: '$left' }, { $formkit: 'text', key: '$right' },
    { $formkit: 'text', name: 'retained' },
  ], { left: 'a', right: 'b', kind: 'text' });
  await Promise.resolve();
  const inputs = () => [...host.querySelectorAll('input')];
  const [left, right, retained] = inputs();
  const nodes = [...kit.node.children];
  expect(() => fragment.updateData({ left: 'a', right: 'a', kind: 'email' })).toThrow(/Unique sibling field keys/);
  expect(inputs()[0]).toBe(left);
  expect(inputs()[1]).toBe(right);
  expect(inputs()[2]).toBe(retained);
  nodes.forEach((node, index) => expect(kit.node.children[index]).toBe(node));
  await Promise.resolve();
  fragment.updateData({ left: 'a', right: 'b', kind: 'text' });
  expect(kit.node.children).toHaveLength(3);
  fragment.updateData({ left: 'b', right: 'a', kind: 'text' });
  expect(inputs()[0]).toBe(right);
  expect(inputs()[1]).toBe(left);
  expect(inputs()[2]).toBe(retained);
  fragment.updateData({ left: 'b', right: 'a', kind: 'email' });
  expect(inputs()[0]).not.toBe(right);
  expect(inputs()[0].type).toBe('email');
  expect(inputs()[1]).toBe(left);
  expect(inputs()[2]).toBe(retained);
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

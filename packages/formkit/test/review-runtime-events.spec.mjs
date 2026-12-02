import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './fixtures/native-form-consumer.mjs';
const owners = [];
afterEach(() => { for (const owner of owners.splice(0)) {owner.destroy();} document.body.replaceChildren(); });
function open(options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const result = openForm({ attachFormKit }, { Region, View }, { host, ...options });
  owners.push(result.region);return { ...result, host };
}
it.each(['group', 'list'])('publishes changes made through a public %s node', async kind => {
  const { kit, owner } = open();
  const container = kind === 'group' ? kit.group('branch') : kit.list('branch');
  const changes = [];owner.on('form:change', values => changes.push(values));
  const value = kind === 'group' ? { city: 'Paris' } : ['one'];
  await container.node.input(value, false);
  expect(changes.at(-1)).toEqual({ branch: value });
});
it('refreshes classes when an earlier public prop listener changes class configuration', async() => {
  const { kit, owner, host } = open({ config: { rootClasses: (section, node) => ({ [section + '-disabled']: !!node.props.disabled }) } });
  const field = owner.showChildView('fields', kit.field({ name: 'answer', onNode(node) {
    node.on('prop:disabled', () => {node.config.classes = { input: 'decorated' };});
  } }));
  const input = host.querySelector('input');
  expect(() => field.updateField({ disabled: true })).not.toThrow();
  await vi.waitFor(() => expect(input.classList.contains('input-disabled')).toBe(true));
  expect(input.classList.contains('decorated')).toBe(true);
});
it('lets a nested loop shadow the outer group slot alias', () => {
  const { kit, owner, host } = open();
  owner.showChildView('fields', kit.schema({ $formkit: 'group', name: '$row.id', for: ['row', '$rows'], children: [
    { $formkit: 'text', for: ['row', '$row.children'], name: '$row' },
  ] }, { data: { rows: [{ id: 'team', children: ['a', 'b'] }] } }));
  expect([...host.querySelectorAll('input')].map(el => el.name)).toEqual(['a', 'b']);
});
it('does not project Object.prototype properties into an updated field named slot scope', () => {
  const { kit, owner, host } = open();
  const field = owner.showChildView('fields', kit.field({ name: 'answer', help: 'Help' }));
  // eslint-disable-next-line no-extend-native -- Verify built-in scope exclusion; the property is restored in finally.
  Object.defineProperty(Object.prototype, '__schemaLeak', { value: 'Leaked', enumerable: true, writable: true, configurable: true });
  try {
    field.updateField({ children: { help: { $el: 'strong', children: '$__schemaLeak' } } });
    expect(host.querySelector('strong').textContent).toBe('');
  } finally {delete Object.prototype.__schemaLeak;}
});

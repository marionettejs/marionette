import { expect, it, onTestFinished, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { defaultConfig, FormKit, FormKitSchema, plugin } from '@formkit/vue';
import { attachFormKit } from '@mnjs/formkit';
import { Region, View } from 'marionette';
import { openTestForm, testHost } from './fixtures/test-resources.mjs';

it.each([0, '0'].flatMap(name =>
  ['native schema', 'projected component', 'Vue schema', 'Vue component'].map(mode => ({ name, mode }))
))('preserves submitted field identity for %j', async({ name, mode }) => {
  const host = testHost(), saved = vi.fn(), destroyed = vi.fn();
  let node, submit, destroy;
  const capture = current => {node = current;node.on('destroyed', destroyed);};
  const props = { name: '$candidate', onNode: '$capture', config: { delay: 0 } };
  const schema = mode.endsWith('component') ? { $cmp: 'FormKit', props: { type: 'text', ...props } } : { $formkit: 'text', ...props };
  if (mode.startsWith('Vue')) {
    const app = createApp({ render: () => h(FormKit, { type: 'form', actions: false, onSubmit: saved }, {
      default: () => h(FormKitSchema, { schema, data: { candidate: name, capture } }),
    }) });
    app.use(plugin, defaultConfig);
    onTestFinished(() => {if (host.childNodes.length) {app.unmount();}});
    app.mount(host);await nextTick();
    submit = () => host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    destroy = () => app.unmount();
  } else {
    const { kit, owner, region } = openTestForm({ attachFormKit }, { Region, View }, { host, onSubmit: saved });
    owner.showChildView('fields', kit.schema(schema, { data: { candidate: name, capture } }));
    submit = () => kit.submit(new Event('submit', { cancelable: true }));
    destroy = () => region.destroy();
  }
  expect(node).toBeDefined();
  const input = host.querySelector('input');
  expect(input.name).toBe(String(node.name));
  if (mode === 'native schema' || name === '0') {
    expect(node.name).toBe('0');
  } else {
    expect(node.name).not.toBe('0');
    expect(typeof node.name).toBe('string');
    expect(node.name.length).toBeGreaterThan(0);
  }
  input.value = 'Edited';input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(node.value).toBe('Edited'));
  submit();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(saved.mock.calls[0][0]).toEqual({ [node.name]: 'Edited' });
  expect(destroyed).not.toHaveBeenCalled();
  destroy();
  expect(destroyed).toHaveBeenCalledTimes(1);
  expect(host.childNodes).toHaveLength(0);
});

import { showNativeSchemaForm } from './native-schema-fixture.mjs';

export async function openStandaloneIcon(host, arm) {
  const requests = [], presses = [], clicks = [];
  const names = ['initial', 'current', 'after-destroy'];
  const pending = new Map(names.map(name => ['standalone-' + name, Promise.withResolvers()]));
  const props = {
    'aria-label': 'Run icon action',
    iconLoader(name) {
      requests.push(name);
      return pending.get(name)?.promise;
    },
    onKeyDown(event) { presses.push([event.key, event.isTrusted]); },
    onClick() { clicks.push(true); },
  };
  const initial = 'standalone-initial';
  let rename, destroy;
  if (arm === 'marionette') {
    const owner = await showNativeSchemaForm(host, {
      schema: [{ $cmp: 'FormKitIcon', props: { ...props, icon: '$name' } }], data: { name: initial },
    });
    rename = name => owner.fragment.updateData({ name }); destroy = owner.destroy;
  } else if (arm === 'vue') {
    const { createApp, h, ref } = await import('vue');
    const { defaultConfig, FormKitIcon, plugin } = await import('@formkit/vue');
    const icon = ref(initial);
    const app = createApp({ render: () => h(FormKitIcon, { ...props, icon: icon.value }) });
    app.use(plugin, defaultConfig());
    app.mount(host);
    rename = name => { icon.value = name; }; destroy = () => app.unmount();
  } else if (arm === 'react') {
    const { createElement: h } = await import('react');
    const { flushSync } = await import('react-dom');
    const { createRoot } = await import('react-dom/client');
    const { defaultConfig, FormKitIcon, FormKitProvider } = await import('@formkit/react');
    const root = createRoot(host), config = defaultConfig();
    rename = name => flushSync(() => root.render(h(FormKitProvider, { config },
      h(FormKitIcon, { ...props, icon: name }))));
    rename(initial);
    destroy = () => flushSync(() => root.unmount());
  } else { throw new Error('Choose a known FormKit peer'); }
  return {
    requests, presses, clicks, rename, destroy,
    async resolve(name) {
      pending.get(name).resolve(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>${name}</title><path d="M0 0L1 1"/></svg>`);
      // Allow all promise handlers and peer paints to run before inspecting a late result.
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    },
  };
}

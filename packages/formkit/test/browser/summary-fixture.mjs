import { showNativeSchemaForm } from './native-schema-fixture.mjs';

const fields = [
  { type: 'text', id: 'summary-name', name: 'name', label: 'Name', validation: 'required', validationVisibility: 'submit' },
  { type: 'text', id: 'summary-email', name: 'email', label: 'Email', validation: 'required', validationVisibility: 'submit' },
];

export async function openValidationSummary(host, arm) {
  const submissions = [];
  const onSubmit = values => { submissions.push(structuredClone(values)); };

  if (arm === 'marionette') {
    const { destroy } = await showNativeSchemaForm(host, {
      schema: [
        { $cmp: 'FormKitSummary' },
        ...fields.map(({ type, ...props }) => ({ $formkit: type, ...props })),
        { $formkit: 'submit', label: 'Send' },
      ],
      onSubmit,
    });
    return { submissions, destroy };
  }

  const form = { type: 'form', actions: false, onSubmit };
  if (arm === 'vue') {
    const { createApp, h } = await import('vue');
    const { defaultConfig, FormKit, FormKitSummary, plugin } = await import('@formkit/vue');
    const app = createApp({
      render: () => h(FormKit, form, {
        default: () => [
          h(FormKitSummary),
          ...fields.map(props => h(FormKit, props)),
          h('button', { type: 'submit' }, 'Send'),
        ],
      }),
    });
    app.use(plugin, defaultConfig);
    app.mount(host);
    return { submissions, destroy: () => app.unmount() };
  }

  if (arm === 'react') {
    const { createElement: h } = await import('react');
    const { flushSync } = await import('react-dom');
    const { createRoot } = await import('react-dom/client');
    const { defaultConfig, FormKit, FormKitSummary, FormKitProvider } = await import('@formkit/react');
    const root = createRoot(host);
    flushSync(() => root.render(h(FormKitProvider, { config: defaultConfig() },
      h(FormKit, form,
        h(FormKitSummary),
        ...fields.map(props => h(FormKit, { ...props, key: props.id })),
        h('button', { type: 'submit' }, 'Send')))));
    return { submissions, destroy: () => flushSync(() => root.unmount()) };
  }

  throw new Error('Choose a known FormKit peer');
}

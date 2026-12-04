import { showNativeSchemaForm } from './native-schema-fixture.mjs';

export const sampleServerErrors = {
  form: 'The sample service rejected this submission.',
  email: 'Use a different email address.',
};
const outlet = { 'data-server-errors': '' };
const fields = [
  { type: 'text', id: 'summary-name', name: 'name', label: 'Name', validation: 'required', validationVisibility: 'submit' },
  { type: 'text', id: 'summary-email', name: 'email', label: 'Email', validation: 'required', validationVisibility: 'submit' },
];

export async function openValidationSummary(host, arm) {
  const submissions = [];
  const onSubmit = values => { submissions.push(structuredClone(values)); };
  function receipt(destroy, setErrors) {
    return {
      submissions, destroy,
      rejectSave() {
        if (submissions.length !== 1) {throw new Error('Expected one locally valid submission');}
        setErrors([sampleServerErrors.form], { email: [sampleServerErrors.email] });
      },
      clearSaveErrors: () => setErrors(),
    };
  }

  if (arm === 'marionette') {
    const { form, destroy } = await showNativeSchemaForm(host, {
      schema: [
        { $cmp: 'FormKitSummary' },
        { $el: 'div', attrs: outlet, children: [{ $cmp: 'FormKitMessages' }] },
        ...fields.map(({ type, ...props }) => ({ $formkit: type, ...props })),
        { $formkit: 'submit', label: 'Send' },
      ],
      onSubmit,
    });
    return {...receipt(destroy, form.setErrors), reset: form.reset};
  }

  let node;
  const form = { type: 'form', actions: false, onSubmit, onNode: value => { node = value; } };
  const setPeerErrors = (errors, childErrors) => {
    node.clearErrors();
    if (errors) {node.setErrors(errors, childErrors);}
  };
  if (arm === 'vue') {
    const { createApp, h } = await import('vue');
    const { defaultConfig, FormKit, FormKitMessages, FormKitSummary, plugin } = await import('@formkit/vue');
    const app = createApp({
      render: () => h(FormKit, form, {
        default: () => [
          h(FormKitSummary),
          h('div', outlet, [h(FormKitMessages)]),
          ...fields.map(props => h(FormKit, props)),
          h('button', { type: 'submit' }, 'Send'),
        ],
      }),
    });
    app.use(plugin, defaultConfig);
    app.mount(host);
    return receipt(() => app.unmount(), setPeerErrors);
  }

  if (arm === 'react') {
    const { createElement: h } = await import('react');
    const { flushSync } = await import('react-dom');
    const { createRoot } = await import('react-dom/client');
    const { defaultConfig, FormKit, FormKitMessages, FormKitSummary, FormKitProvider } = await import('@formkit/react');
    const root = createRoot(host);
    flushSync(() => root.render(h(FormKitProvider, { config: defaultConfig() },
      h(FormKit, form,
        h(FormKitSummary),
        h('div', outlet, h(FormKitMessages)),
        ...fields.map(props => h(FormKit, { ...props, key: props.id })),
        h('button', { type: 'submit' }, 'Send')))));
    return receipt(() => flushSync(() => root.unmount()), setPeerErrors);
  }

  throw new Error('Choose a known FormKit peer');
}

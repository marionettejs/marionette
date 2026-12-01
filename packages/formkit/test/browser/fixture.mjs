import { openFixture as openKitchenFixture } from './kitchen-fixture.mjs';
import { openDynamicList } from './dynamic-list-fixture.mjs';
import { showNativeSchemaForm } from './native-schema-fixture.mjs';
import { openValidationSummary } from './summary-fixture.mjs';
import { openStandaloneIcon } from './icon-fixture.mjs';
import { openPendingSaveFixture } from './pending-save-fixture.mjs';

const params = new URLSearchParams(location.search);
const host = document.querySelector('#host');
const toggle = document.querySelector('#show');
const schema = [
  { $formkit: 'text', name: 'name', label: 'Name', id: 'name', key: 'name', delay: 150 },
  { $formkit: 'textarea', name: 'notes', label: 'Notes', id: 'notes', key: 'notes', if: '$shown', delay: 150 },
];

const submissions = [];
const events = [];
const onSubmit = values => { submissions.push(structuredClone(values)); };
for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input', 'change', 'focusin', 'focusout']) {
  host.addEventListener(type, event => {
    events.push({
      type, target: event.target.id, trusted: event.isTrusted, text: event.data ?? null,
      value: event.target.value ?? null, composing: event.isComposing ?? null,
    });
  }, { capture: true });
}

async function mountPeer(arm) {
  if (arm === 'marionette') {
    const stockTest = params.get('scenario') === 'stock-descriptions';
    const fields = stockTest ? [{ ...schema[0], help: '$help' }, schema[1]] : schema;
    let data = stockTest ? { shown: true, help: '' } : { shown: true };
    const { form, fragment, destroy } = await showNativeSchemaForm(host, {
      schema: [...fields, { $formkit: 'submit', label: 'Submit' }], data, onSubmit,
    });
    const updateData = changes => {
      data = { ...data, ...changes };
      fragment.updateData(data);
    };
    return {
      show: shown => updateData({ shown }),
      updateUnchangedData: () => updateData({}),
      describe(help, error) {
        updateData({ help });
        const node = form.node.at('name');
        if (error) { node.setErrors([error]); } else { node.clearErrors(); }
      },
      destroy,
    };
  }

  if (arm === 'vue') {
    const { createApp, h, reactive } = await import('vue');
    const { defaultConfig, FormKit, FormKitSchema, plugin } = await import('@formkit/vue');
    const data = reactive({ shown: true });
    const app = createApp({
      render: () => h(FormKit, { type: 'form', actions: true, onSubmit }, {
        default: () => h(FormKitSchema, { schema, data }),
      }),
    });
    app.use(plugin, defaultConfig);
    app.mount(host);
    return { show: shown => { data.shown = shown; }, destroy: () => app.unmount() };
  }

  if (arm === 'react') {
    const { createElement: h } = await import('react');
    const { flushSync } = await import('react-dom');
    const { createRoot } = await import('react-dom/client');
    const { defaultConfig, FormKit, FormKitSchema, FormKitProvider } = await import('@formkit/react');
    const root = createRoot(host);
    const config = defaultConfig();
    const show = shown => flushSync(() => root.render(
      h(FormKitProvider, { config }, h(FormKit, { type: 'form', actions: true, onSubmit }, h(FormKitSchema, { schema, data: { shown } }))),
    ));
    show(true);
    return { show, destroy: () => flushSync(() => root.unmount()) };
  }

  throw new Error('Choose a known FormKit peer');
}

if (params.get('scenario') === 'stock-kitchen') {
  toggle.hidden = true;
  window.receipt = await openKitchenFixture(host, params.get('arm'));
} else if (params.get('scenario') === 'dynamic-list') {
  toggle.hidden = true;
  window.receipt = await openDynamicList({ host, arm: params.get('arm') });
} else if (params.get('scenario') === 'select-options') {
  toggle.hidden = true;
  const { fragment, destroy } = await showNativeSchemaForm(host, {
    schema: [
      { $formkit: 'select', name: 'choice', id: 'choice', label: 'Choice', value: 'keep', options: '$options' },
      { $formkit: 'submit', label: 'Save' },
    ],
    data: { options: [{ value: 'remove', label: 'Remove' }, { value: 'keep', label: 'Keep' }] },
    onSubmit,
  });
  window.receipt = {
    submissions,
    destroy,
    refreshOptions: () => fragment.updateData({
      options: [{ value: 'keep', label: 'Keep' }, { value: 'new', label: 'New' }],
    }),
  };
} else if (params.get('scenario') === 'stock-reset') {
  toggle.hidden = true;
  const mounted = await showNativeSchemaForm(host, {
    schema: [
      { $formkit: 'text', name: 'note', id: 'reset-note', label: 'Note', value: 'Initial', delay: 10000 },
      { $formkit: 'checkbox', name: 'consent', id: 'reset-consent', label: 'Consent', value: false },
      { $formkit: 'file', name: 'file', id: 'reset-file', label: 'File', multiple: true },
      { $formkit: 'button', label: 'Reset', attrs: { onClick: () => mounted.form.reset() } },
      { $formkit: 'submit', label: 'Save' },
    ],
    onSubmit,
  });
  window.receipt = {
    submissions,
    readValues: () => mounted.form.getValues(),
    settled: () => mounted.form.whenPendingEditsSettled(),
    destroy: mounted.destroy,
  };
} else if (params.get('scenario') === 'validation-summary') {
  toggle.hidden = true;
  window.receipt = await openValidationSummary(host, params.get('arm'));
} else if (params.get('scenario') === 'pending-save') {
  toggle.hidden = true;
  window.receipt = await openPendingSaveFixture(host);
} else if (params.get('scenario') === 'standalone-icon') {
  toggle.hidden = true;
  window.receipt = await openStandaloneIcon(host, params.get('arm'));
} else {
  const owner = await mountPeer(params.get('arm'));
  const show = () => owner.show(toggle.checked);
  toggle.addEventListener('change', show);
  window.receipt = {
    submissions, events, describe: owner.describe, updateUnchangedData: owner.updateUnchangedData,
    destroy() {
      toggle.removeEventListener('change', show);
      owner.destroy();
    },
  };
}

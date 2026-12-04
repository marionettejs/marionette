import { View } from 'marionette';
import { attachFormKit, prepareFormKitScope, formOptionsForScope, bindings, defaultConfig } from '@mnjs/formkit';
import type { ComponentLibrary, FieldSpec, FormState, NativeFormOptions } from '@mnjs/formkit';
import { FormKitMessages, createFormKitHelpers } from '@mnjs/formkit/components';

interface Signup { email: string; subscribed: boolean }
const owner = new View({ tagName: 'form' });
const options: NativeFormOptions<Signup> = {
  values: { email: 'a@example.test', subscribed: false },
  onSubmit(values) { const email: string = values.email; void email; },
};
const form = attachFormKit<Signup>(owner, options);
const email: string = form.getValues().email;
const state: FormState = form.getFormState();
form.setValues({ subscribed: true }, { source: 'programmatic', notify: false });
// @ts-expect-error typed values reject the wrong primitive
form.setValues({ email: 42 });
// @ts-expect-error attach needs a Marionette View owner, not a mounting element
attachFormKit(document.createElement('form'));

const field = form.field({ name: 'email', type: 'email', validation: 'required|email' });
field.updateField({ label: 'Email address', disabled: true });
// @ts-expect-error Patches type-check known input options.
field.updateField({ disabled: 123 });
const fragment = form.group('profile').schema([{ $formkit: 'text', name: 'displayName' }]);
fragment.updateData({ active: true });

const components: ComponentLibrary = {
  Badge({ host, props }) { host.textContent = String(props.text); return { update(next) { host.textContent = String(next.text); } }; },
};
const helpers: ComponentLibrary = createFormKitHelpers();
const messages = FormKitMessages({ host: document.createElement('span'), props: { node: form.node } });
messages.destroy?.();
const configured = defaultConfig({ plugins: [bindings], config: { locale: 'en' }, messages: { en: { validation: { required: 'Required here' } } } });
const customMessage: FieldSpec = { name: 'custom', validationMessages: { required: ({ name }) => `${name} is required` } };
const scope = await prepareFormKitScope({ config: configured });
const scopedOwner = new View({ tagName: 'form' });
const scoped = attachFormKit<Signup>(scopedOwner, formOptionsForScope<Signup>(scope, { values: { email, subscribed: false }, components }));
const scopedEmail: string = scoped.getValues().email;
scoped.setErrors('Root error', { email: 'Email error' });
const submitted: Promise<void> = form.submit(new Event('submit'));
form.reset();
void [state, helpers, customMessage, scopedEmail, submitted];
scopedOwner.destroy();
owner.destroy();

const lexicalOptions: NativeFormOptions = {
  data: { heading: 'Hello' },
  slots: { aside({ parent, before }) { const text = document.createTextNode('Aside'); parent.insertBefore(text, before); return () => text.remove(); } },
};
// @ts-expect-error Lexical data must be an object.
const invalidData: NativeFormOptions = { data: 'Hello' };
// @ts-expect-error Root slots use the public slot callback contract.
const invalidSlots: NativeFormOptions = { slots: { aside: 42 } };
const rowOwner = new View({ model: { id: 'row-a' } });
const rows = form.list('rows');
rows.row(rowOwner);
rows.row(rowOwner, rowOwner.model);
rows.row(rowOwner, 'explicit-key', { index: 0, preserve: true });
// @ts-expect-error A row requires a View owner.
rows.row({ id: 'row-b' });
void [lexicalOptions, invalidData, invalidSlots];
rowOwner.destroy();

form.schema({ if: '$visible', children: [{ $formkit: 'text', name: 'conditionalAnswer' }] });

const inferredFromProps = attachFormKit(new View({ tagName: 'form' }), {
  values: { title: 'Title' },
  formProps: {
    onSubmit(values, node) {
      const title: string = values.title;
      // @ts-expect-error Nested submit hooks keep the inferred string value.
      const wrong: number = values.title;
      node.input(values);void [title, wrong];
    },
    onSubmitRaw(event, node) { event?.preventDefault();node.input({ title: 'Raw' }); },
    onSubmitInvalid(node) { node.setErrors('Invalid'); },
  },
});
const inferredTitle: string = inferredFromProps.getValues().title;
// @ts-expect-error A declared nested hook requires a callback, not a number.
attachFormKit(new View({ tagName: 'form' }), { formProps: { onSubmit: 42 } });
void inferredTitle;

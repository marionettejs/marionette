import type { NativeFormOptions } from '@mnjs/formkit';
import marionette = require('marionette');
import formkit = require('@mnjs/formkit');
import components = require('@mnjs/formkit/components');
import type { NativeForm } from '@mnjs/formkit';

const owner = new marionette.View({ tagName: 'form' });
const attached: NativeForm<{ title: string }> = formkit.attachFormKit<{ title: string }>(owner, { values: { title: 'Title' } });
attached.reset();
const title: string = attached.getValues().title;
// @ts-expect-error the value is a string
const invalid: number = attached.getValues().title;
attached.setValues({ title: 'Updated' });
// @ts-expect-error The CJS declarations reject the wrong field value.
attached.setValues({ title: false });
attached.field({ name: 'title' }).updateField({ disabled: true });
const scope = formkit.prepareFormKitScope();
void scope.then(value => {
  const view = new marionette.View({ tagName: 'form' });
  formkit.attachFormKit(view, formkit.formOptionsForScope(value));
  view.destroy();
});
const helpers = components.createFormKitHelpers();
void [title, invalid, helpers];
owner.destroy();

const lexicalOptions: NativeFormOptions = {
  data: { heading: 'Hello' },
  slots: { aside({ parent, before }) { const text = document.createTextNode('Aside'); parent.insertBefore(text, before); return () => text.remove(); } },
};
// @ts-expect-error Lexical data must be an object.
const invalidData: NativeFormOptions = { data: 'Hello' };
// @ts-expect-error Root slots use the public slot callback contract.
const invalidSlots: NativeFormOptions = { slots: { aside: 42 } };
const rowOwner = new marionette.View({ model: { id: 'row-a' } });
const rows = attached.list('rows');
rows.row(rowOwner);
rows.row(rowOwner, rowOwner.model);
rows.row(rowOwner, 'explicit-key', { index: 0, preserve: true });
// @ts-expect-error A row requires a View owner.
rows.row({ id: 'row-b' });
void [lexicalOptions, invalidData, invalidSlots];
rowOwner.destroy();

attached.schema({ if: '$visible', children: [{ $formkit: 'text', name: 'conditionalAnswer' }] });

const inferredFromProps = formkit.attachFormKit(new marionette.View({ tagName: 'form' }), {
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
formkit.attachFormKit(new marionette.View({ tagName: 'form' }), { formProps: { onSubmit: 42 } });
void inferredTitle;

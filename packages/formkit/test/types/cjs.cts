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

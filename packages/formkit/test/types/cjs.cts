import formkit = require('@mnjs/formkit');
import components = require('@mnjs/formkit/components');
import type { MountedForm } from '@mnjs/formkit';
const mounted: MountedForm<{ title: string }> = formkit.mount<{ title: string }>({
  host: document.createElement('main'), fields: [{ name: 'title' }], values: { title: 'Title' }
});
const value: string = mounted.getValues().title;
// @ts-expect-error the value is a string
const invalid: number = mounted.getValues().title;
const scope = formkit.prepareFormKitScope();
void scope.then(value => new formkit.FormKitView(formkit.formOptionsForScope(value)));
const helpers = components.createFormKitHelpers();
void [value, invalid, helpers];
mounted.destroy();

import marionette = require('marionette');
const owner = new marionette.View({ tagName: 'form' });
const attached = formkit.attachFormKit<{ title: string }>(owner);
attached.reset();
const title: string = attached.getValues().title;
attached.setValues({ title: 'Updated' });
// @ts-expect-error The CJS declarations also reject the wrong field value.
attached.setValues({ title: false });
void title;
owner.destroy();

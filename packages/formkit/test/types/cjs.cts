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

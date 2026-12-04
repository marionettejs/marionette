import marionette = require('marionette');
import formkit = require('@mnjs/formkit');
import type { FieldSpec, ComponentFactoryContext } from '@mnjs/formkit';
type IsAny<T> = 0 extends (1 & T) ? true : false;
type AssertFalse<T extends false> = T;
interface Values { title: string; subscribed: boolean }
const owner = new marionette.View({tagName: 'form'});
const form = formkit.attachFormKit<Values>(owner,{values:{title:'a'}});
type ValueNotAny = AssertFalse<IsAny<ReturnType<typeof form.getValues>>>;
type NodeNotAny = AssertFalse<IsAny<typeof form.node>>;
type StateNotAny = AssertFalse<IsAny<ReturnType<typeof form.getFormState>>>;
type FactoryPropsNotAny = AssertFalse<IsAny<ComponentFactoryContext['props']>>;
type FieldNotAny = AssertFalse<IsAny<ReturnType<typeof form.field>>>;
type FragmentNotAny = AssertFalse<IsAny<ReturnType<typeof form.schema>>>;
const title: string = form.getValues().title;
// @ts-expect-error Values retain declared primitive types.
const invalid: number = form.getValues().title;
// @ts-expect-error Partial updates do not accept undeclared properties.
form.setValues({ unknownField: true });
// @ts-expect-error Native field labels retain a string contract.
const badField: FieldSpec = { label: 44 };
// @ts-expect-error Invalid lifecycle methods are not accidental any.
form.nonexistentOperation();
// @ts-expect-error Native typed values don't accept a boolean title.
form.setValues({title:false});
const fragment = form.schema([{$formkit:'text',name:'title'}]);
fragment.updateData({foo: 1});
// @ts-expect-error Fragment data is an object.
fragment.updateData(false);
const field = form.field({name:'title'});
field.updateField({label:'Updated label'});
// @ts-expect-error The native submit boundary requires the Event.
form.submit();
void formkit.prepareFormKitScope().then(scope => {
  const view = new marionette.View({tagName:'form'});
  formkit.attachFormKit(view, formkit.formOptionsForScope(scope));
  view.destroy();
});
void [title,invalid,badField];
owner.destroy();

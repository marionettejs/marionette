import { View } from 'marionette';

const SetupView = View.extend({
  initialize() {},
  createState() { return { count: 0 }; },
});
const view = new SetupView({ model: {} });
view.getState().count.toFixed();
// @ts-expect-error State inference is retained.
view.getState().count = 'wrong';

const Parent = View.extend({
  /** @param {{label: string}} options Constructor options. */
  initialize(options) {},
});
const Child = Parent.extend({
  initialize() { this.options.label.toUpperCase(); },
});
new Child({ label: 'child' });
// @ts-expect-error Required parent options are retained.
new Child();
// @ts-expect-error Inherited option types are retained.
new Child({ label: 1 });

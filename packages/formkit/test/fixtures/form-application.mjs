// Test composition using the public helpers; the package does not own Application hooks.
import { Application } from 'marionette';
import { FormKitView, formOptionsForScope, prepareFormKitScope } from '@mnjs/formkit';

export const FormApplication = Application.extend({
  prepareStart(options, { signal }) {
    return prepareFormKitScope({ config: this.getOption('config'), ...options }, { signal });
  },

  onStart(_app, options, scope) {
    this.scope = scope;
    const region = this.getRegion();
    if (!region) { return; }
    const host = typeof region.el === 'string' ? region.getEl(region.el) : region.el;
    this.showView(this.createFormView({
      ...formOptionsForScope(scope, options?.form ?? this.getOption('form')),
      domRoot: host?.getRootNode(),
    }));
  },

  onStop() { this.scope = undefined; },

  createFormView(options) { return new FormKitView(options); },
});

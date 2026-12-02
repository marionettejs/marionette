import { Application, View } from 'marionette';
import { attachFormKit, formOptionsForScope, prepareFormKitScope } from '@mnjs/formkit';
import { testResource } from './test-resources.mjs';

export function createAttachedFormView(settings, fields = []) {
  const regions = Object.fromEntries(fields.map((_, index) => [index, `[data-field="${index}"]`]));
  const markup = fields.map((_, index) => `<div data-field="${index}"></div>`).join('');
  const owner = testResource(new View({
    tagName: 'form',
    template: () => markup,
    regions,
    events: { submit: event => owner.form.submit(event) },
  }));
  owner.form = attachFormKit(owner, settings);
  owner.on('render', () => {
    fields.forEach((spec, index) => owner.showChildView(String(index), owner.form.field(spec)));
  });
  return owner;
}

// Application owns startup and the Region; each ordinary View owns one Core form.
export const AttachedFormApplication = Application.extend({
  prepareStart(options, { signal }) {
    return prepareFormKitScope({ config: this.getOption('config'), ...options }, { signal });
  },
  onStart(_app, options, scope) {
    this.scope = scope;
    const region = this.getRegion();
    if (!region) { return; }
    const host = typeof region.el === 'string' ? region.getEl(region.el) : region.el;
    const { fields, ...settings } = options?.form ?? this.getOption('form') ?? {};
    this.showView(this.createFormView(formOptionsForScope(scope, {
      ...settings, domRoot: host?.getRootNode(),
    }), fields));
  },
  onStop() { this.scope = undefined; },
  createFormView: createAttachedFormView,
});

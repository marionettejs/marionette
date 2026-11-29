import { expect, it } from 'vitest';
import { createMarionette, DomApi } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('reports the primary schema error and releases earlier fields if configured cleanup also fails', () => {
  const runtime = createMarionette();
  const primary = new Error('configured schema attribute');
  const secondary = new Error('configured field detach after failure');
  let failures = 0, detachAttempts = 0, disposed = false, cleanup = true;
  runtime.View.setDomApi({
    setAttributes(element, attrs) {
      if (attrs['data-primary']) {
        failures++;
        throw primary;
      }
      return DomApi.setAttributes.call(this,element,attrs);
    },
    detachEl(element) {
      if (cleanup && failures && element.getAttribute('data-mnjs-formkit-field') === 'answer') {
        detachAttempts++;
        throw secondary;
      }
      return DomApi.detachEl.call(this,element);
    },
  });
  const owner = new runtime.View({ tagName: 'form', template: () => '<div class="fields"></div>', regions: { fields: '.fields' } });
  const form = attachFormKit(owner, {runtime});
  const child = form.schema([
    { $formkit: 'text', name: 'answer', onNode(node) {node.on('destroyed', () => {disposed = true;});} },
    { $el: 'aside', attrs: {'data-primary': 'fail'} },
  ]);
  try {
    let error;
    owner.render();
    try {owner.showChildView('fields',child);} catch (actual) {error = actual;}
    expect(error).toBe(primary);
    expect(failures).toBe(1);
    expect(detachAttempts).toBe(1);
    expect(disposed).toBe(true);
    expect(form.node.at('answer')).toBeUndefined();
  } finally {
    cleanup = false;
    child.destroy();
    owner.destroy();
  }
});

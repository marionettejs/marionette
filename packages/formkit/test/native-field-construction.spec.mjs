import { expect, it } from 'vitest';
import { DomApi, createMarionette } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it.each(['direct', 'projected', 'opaque', 'projected placement', 'opaque placement'])(
  'keeps a failed %s field out of the live Core tree',
  mode => {
    const failure = new Error('custom field DOM rejected');
    const runtime = createMarionette();
    runtime.View.setDomApi({
      setAttributes(element, attrs) {
        if (!mode.endsWith('placement') && attrs['data-mnjs-formkit-field'] === 'probe') { throw failure; }
        return DomApi.setAttributes.call(this, element, attrs);
      },
      moveEl(element, target, before) {
        if (mode.endsWith('placement') && element.getAttribute?.('data-mnjs-formkit-field') === 'probe') { throw failure; }
        return DomApi.moveEl.call(this, element, target, before);
      },
    });
    const Host = runtime.View.extend({ tagName: 'form' });
    const host = new Host();
    const form = attachFormKit(host, {runtime});
    const stock = { $formkit: 'text', name: 'probe' };
    const opaque = { $cmp: 'FormKit', props: { type: 'text', name: 'probe' }, slots: { default: 'example' } };
    const field = mode === 'direct' ? form.field({ name: 'probe' }) :
      form.schema(mode.startsWith('projected') ? stock : opaque);
    try {
      let caught;
      try {field.render();} catch (error) {caught = error;}
      expect(caught).toBe(failure);
      expect(form.node.at('probe') === undefined).toBe(true);
    } finally {
      field.destroy();
      host.destroy();
    }
  },
);

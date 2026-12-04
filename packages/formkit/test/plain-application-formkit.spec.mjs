import { testResource, testHost } from './fixtures/test-resources.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Application, Region, View } from 'marionette';
import { attachFormKit, formOptionsForScope, prepareFormKitScope } from '@mnjs/formkit';

function assemble(settings, schema) {
  const view = testResource(new View({ tagName: 'form', template: () => '<div class="fields"></div>', regions: { fields: '.fields' } }));
  const form = attachFormKit(view, settings);
  view.on('render', () => view.showChildView('fields',form.schema(schema)));
  return {view,form};
}

it('uses the exact FormKit scope logic without subclassing FormKitApplication', async() => {
  const seen = [];
  const host = testHost();
  const App = Application.extend({
    async prepareStart({label, delayed, shouldFail}, {signal}) {
      if (delayed) {await delayed;}
      if (shouldFail) {throw Error('own preparation failed');}
      const forms = await prepareFormKitScope({config: { locale: 'en'}}, {signal});
      return {label, forms};
    },
    onStart(_app, _options, {label, forms}) {
      const {view} = assemble(formOptionsForScope(forms, {
        values: {title: label}, domRoot: host.getRootNode(),
      }), {$formkit: 'text',name: 'title',label});
      this.showView(view);
      seen.push(view);
    },
    onStop() { seen.push('stop'); },
  });
  const app = testResource(new App({region: {el: host}}));
  try {
    expect(await app.start({label: 'First'})).toBe(true);
    expect(host.querySelector('input').value).toBe('First');
    const first = seen[0];
    await expect(app.restart({shouldFail: true})).rejects.toThrow('own preparation failed');
    expect(app.getView()).toBe(first);
    const gate = Promise.withResolvers();
    const obsolete = app.restart({label: 'Obsolete',delayed: gate.promise});
    expect(await app.restart({label: 'Second'})).toBe(true);
    gate.resolve();
    expect(await obsolete).toBe(false);
    expect(first.isDestroyed()).toBe(true);
    expect(host.querySelector('input').value).toBe('Second');
    app.stop();
    expect(seen[1].isDestroyed()).toBe(true);
    expect(seen[2]).toBe('stop');
    expect(host.childNodes).toHaveLength(0);
  } finally { app.destroy(); host.remove(); }
});

it('passes a prepared scope by identity and leaves failed onStart cleanup to plain Application', async() => {
  const shadow = testHost(document.body.appendChild(document.createElement('aside'))).attachShadow({mode: 'open'});
  const host = testHost(shadow.appendChild(document.createElement('section')));
  const scope = await prepareFormKitScope({config: {locale: 'en'}});
  const error = new Error('onStart failed');
  let view;
  const App = Application.extend({
    prepareStart(_options, {signal}) { signal.throwIfAborted(); return scope; },
    onStart(_app, _options, borrowed) {
      expect(borrowed).toBe(scope);
      expect(this.isRunning()).toBe(true);
      const prepared = assemble(formOptionsForScope(borrowed, {
        domRoot: this.getRegion().el.getRootNode(),
      }), {$formkit: 'text',name: 'title'});
      view = prepared.view;
      this.showView(view);
      expect(view.el.getRootNode()).toBe(shadow);
      expect(host.querySelector('input').getRootNode()).toBe(shadow);
      throw error;
    },
  });
  const app = testResource(new App({region: {el: host}}));
  try {
    await expect(app.start()).rejects.toBe(error);
    expect(app.isRunning()).toBe(true);
    app.stop();
    expect(view.isDestroyed()).toBe(true);
    expect(host.childNodes).toHaveLength(0);
  } finally { app.destroy(); shadow.host.remove(); }
});

it('uses the same imported config factory for Application helpers and LazyProvider', async() => {
  const configFile = pathToFileURL(resolve('test/fixtures/probe-formkit-config.mjs')).href;
  const host = testHost();
  const scope = await prepareFormKitScope({configFile});
  const plain = assemble(formOptionsForScope(scope), {$formkit: 'text',name: 'plain'});
  plain.view.render();
  expect(plain.form.node.at('plain').props.fromProbeConfig).toBe('loaded');
  const root = testResource(new Region({el: host}));
  const lazy = assemble({}, {
    $cmp: 'FormKitLazyProvider', props: {configFile}, children: [
      {$formkit: 'text',name: 'lazy'},
    ],
  });
  root.show(lazy.view);
  try {
    await vi.waitFor(() => expect(lazy.form.node.at('lazy')?.props.fromProbeConfig).toBe('loaded'));
    expect(host.querySelector('input[name="lazy"]')).not.toBeNull();
  } finally {root.destroy(); plain.view.destroy(); host.remove();}
});

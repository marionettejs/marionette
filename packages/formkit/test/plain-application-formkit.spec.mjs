import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Application } from 'marionette';
import { FormKitView, mount, formOptionsForScope, prepareFormKitScope } from '@mnjs/formkit';

it('uses the exact FormKit scope logic without subclassing FormKitApplication', async() => {
  const seen = [];
  const host = document.body.appendChild(document.createElement('main'));
  const App = Application.extend({
    async prepareStart({label, delayed, shouldFail}, {signal}) {
      if (delayed) {await delayed;}
      if (shouldFail) {throw Error('own preparation failed');}
      const forms = await prepareFormKitScope({config: { locale: 'en'}}, {signal});
      return {label, forms};
    },
    onStart(_app, _options, {label, forms}) {
      const view = new FormKitView(formOptionsForScope(forms,{
        fields: [{name: 'title',label}], values: {title: label}, domRoot: host.getRootNode(),
      }));
      this.showView(view);
      seen.push(view);
    },
    onStop() { seen.push('stop'); },
  });
  const app = new App({region: {el: host}});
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
  const shadow = document.body.appendChild(document.createElement('aside')).attachShadow({mode: 'open'});
  const host = shadow.appendChild(document.createElement('section'));
  const scope = await prepareFormKitScope({config: {locale: 'en'}});
  const error = new Error('onStart failed');
  let view;
  const App = Application.extend({
    prepareStart(_options, {signal}) { signal.throwIfAborted(); return scope; },
    onStart(_app, _options, borrowed) {
      expect(borrowed).toBe(scope);
      expect(this.isRunning()).toBe(true);
      view = new FormKitView(formOptionsForScope(borrowed, {
        fields: [{name: 'title'}], domRoot: this.getRegion().el.getRootNode(),
      }));
      this.showView(view);
      expect(view.node.props.__root).toBe(shadow);
      expect(view.node.at('title').props.__root).toBe(shadow);
      throw error;
    },
  });
  const app = new App({region: {el: host}});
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
  const host = document.body.appendChild(document.createElement('main'));
  const scope = await prepareFormKitScope({configFile});
  const Form = new FormKitView(formOptionsForScope(scope,{fields: [{name: 'plain'}]}));
  Form.render();
  expect(Form.node.at('plain').props.fromProbeConfig).toBe('loaded');
  const lazy = mount({host, schema: [{
    $cmp: 'FormKitLazyProvider', props: {configFile}, children: [
      {$formkit: 'text',name: 'lazy'},
    ],
  }]});
  try {
    await vi.waitFor(() => expect(lazy.node.at('lazy')?.props.fromProbeConfig).toBe('loaded'));
    expect(host.querySelector('input[name="lazy"]')).not.toBeNull();
  } finally {lazy.destroy(); Form.destroy(); host.remove();}
});

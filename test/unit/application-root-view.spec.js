import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setFixtures } from '../setup/fixtures.js';
'use strict';

import _ from 'underscore';

import { Application } from 'marionette';
import { Region } from 'marionette';
import { View } from 'marionette';
import { MarionetteError } from '@mnjs/utils';

const RootView = View.extend({
  template: _.template('<span>root</span>')
});

describe('Application root View ownership', function() {
  beforeEach(function() {
    setFixtures('<div id="application-root"></div>');
  });

  it('reports a missing root Region only when there is a View to show', async function() {
    const app = new Application();
    const view = new RootView();
    try {
      expect(app.showView()).toBeUndefined();
      expect(() => app.showView(view)).toThrow(expect.objectContaining({
        name: 'ApplicationError',
        code: 'MN0041',
        message: expect.stringContaining('Configure the Application region')
      }));
      expect(() => app.showView()).toThrow(MarionetteError);
      expect(app.getView()).toBe(view);
      expect(view.isRendered()).toBe(false);
    } finally {
      await app.destroy();
    }
    expect(view.isDestroyed()).toBe(true);
  });

  it('shows and reads its selected View', function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const view = new RootView();
    const renders = vi.fn();
    const attaches = vi.fn();
    view.on('render', renders);
    view.on('attach', attaches);
    const show = vi.spyOn(region, 'show');

    expect(app.getView()).toBeUndefined();
    expect(app.showView(view)).to.equal(view);
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(view);
    expect(renders).toHaveBeenCalledTimes(1);
    expect(attaches).toHaveBeenCalledTimes(1);
    expect(app.getRegion()).to.equal(region);
    expect(app.getView()).to.equal(view);
    expect(app.showView(view, { allowMissingEl: false })).to.equal(view);
    expect(show).toHaveBeenCalledTimes(1);
    expect(renders).toHaveBeenCalledTimes(1);
    expect(attaches).toHaveBeenCalledTimes(1);

    region.destroy();
  });

  it('leaves unmanaged HTML alone when the Region has no View', async function() {
    const region = new Region({ el: document.querySelector('#application-root') });
    region.el.innerHTML = '<span>Unmanaged content</span>';
    const app = new Application({ region });

    expect(await app.stop()).toBe(true);
    expect(app.getView()).toBeUndefined();
    expect(region.el.innerHTML).to.equal('<span>Unmanaged content</span>');

    await app.destroy();
    region.destroy();
  });

  it('stops a directly shown View in an Application-created Region', async function() {
    const app = new Application({ region: '#application-root' });
    const view = new RootView();

    app.getRegion().show(view);

    expect(app.getView()).toBeUndefined();
    expect(await app.stop()).toBe(true);
    expect(view.isDestroyed()).toBe(true);
    expect(app.getRegion().currentView).toBeUndefined();

    await app.destroy();
  });

  it('retains a directly shown View in an Application-created Region', async function() {
    const app = new Application({ region: '#application-root' });
    const view = new RootView();

    app.getRegion().show(view);

    expect(await app.restart()).toBe(true);
    expect(view.isDestroyed()).toBe(false);
    expect(app.getRegion().currentView).toBe(view);

    await app.destroy();
  });

  it('does not adopt a View already shown before the Region is supplied', async function() {
    const region = new Region({ el: '#application-root' });
    const view = new RootView();
    region.show(view);
    const app = new Application({ region });

    expect(app.getView()).toBeUndefined();
    expect(await app.stop()).toBe(true);
    expect(view.isDestroyed()).toBe(false);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
    expect(view.isDestroyed()).toBe(false);
    view.destroy();
    region.destroy();
  });

  it('clears its View when a borrowed Region is emptied externally', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const view = new RootView();

    await app.start();
    app.showView(view);
    region.empty();

    expect(view.isDestroyed()).toBe(true);
    expect(app.isRunning()).toBe(true);
    expect(app.getView()).toBeUndefined();

    await app.stop();
    expect(region.hasView()).toBe(false);

    await app.destroy();
    region.destroy();
  });

  it('does not adopt or stop an externally shown replacement View', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const rootView = new RootView();
    const replacement = new RootView();

    await app.start();
    app.showView(rootView);
    region.show(replacement);

    expect(rootView.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();
    expect(region.currentView).to.equal(replacement);

    await app.stop();
    expect(region.currentView).toBe(replacement);
    expect(replacement.isDestroyed()).toBe(false);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
    expect(region.isDestroyed()).toBe(false);
    replacement.destroy();
    region.destroy();
  });

  it('does not let a detached prior root clear the current root later', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const firstView = new RootView();
    const secondView = new RootView();

    app.showView(firstView);
    expect(region.detachView()).to.equal(firstView);
    expect(app.getView()).toBeUndefined();

    app.showView(secondView);
    firstView.destroy();

    expect(app.getView()).to.equal(secondView);
    expect(await app.stop()).toBe(true);
    expect(secondView.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
    region.destroy();
  });

  it('preserves a later externally shown View when stopped again', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    await app.start();
    await app.stop();

    const view = new RootView();
    region.show(view);
    expect(app.getView()).toBeUndefined();
    expect(await app.stop()).toBe(true);
    expect(view.isDestroyed()).toBe(false);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
    view.destroy();
    region.destroy();
  });

  it('does not reclaim a detached View re-shown externally', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const view = new RootView();

    app.showView(view);
    expect(region.detachView()).to.equal(view);
    region.show(view);

    expect(app.getView()).toBeUndefined();
    expect(await app.stop()).toBe(true);
    expect(region.currentView).toBe(view);
    expect(view.isDestroyed()).toBe(false);

    region.detachView();
    region.destroy();
    expect(view.isDestroyed()).toBe(false);
    await app.destroy();
    view.destroy();
  });

  it('does not reclaim a transferred root after stopping unrelated Region listeners', async function() {
    const region = new Region({ el: '#application-root' });
    const other = new Region({ el: document.createElement('section') });
    const app = new Application({ region });
    const root = new RootView();
    app.showView(root);
    const show = vi.fn();
    app.listenTo(region, 'show', show);
    app.stopListening(region);
    region.detachView();
    other.show(root);
    expect(app.getView()).toBeUndefined();
    app.showView();
    expect(region.currentView).toBeUndefined();
    expect(other.currentView).toBe(root);
    expect(show).not.toHaveBeenCalled();
    await app.destroy();
    expect(root.isDestroyed()).toBe(false);
    other.destroy();
    region.destroy();
  });

  it('keeps a selected View prepared when the host Region cannot show it', async function() {
    const region = new Region({
      el: '#missing-application-root',
      allowMissingEl: true
    });
    const app = new Application({ region });
    const view = new RootView();

    expect(app.showView(view)).to.equal(view);
    expect(app.getView()).to.equal(view);
    expect(view.isRendered()).toBe(false);

    await app.destroy();
    expect(view.isDestroyed()).toBe(true);
    region.el = document.querySelector('#application-root');
    region.destroy();
  });

  it('stops children before emptying its root View and completing stop', async function() {
    const events = [];
    const region = new Region({ el: '#application-root' });
    const app = new (Application.extend({
      onStop() { events.push('application:stop'); }
    }))({ region });
    const child = new (Application.extend({
      onStop() { events.push('child:stop'); }
    }))();
    const view = new (RootView.extend({
      onDestroy() { events.push('view:destroy'); }
    }))();

    app.addChildApp('child', child);
    await child.start();
    await app.start();
    app.showView(view);

    expect(await app.stop()).toBe(true);
    expect(events).to.deep.equal([
      'child:stop',
      'view:destroy',
      'application:stop'
    ]);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
    region.destroy();
  });

  it('stops a root View shown while the Application is stopped', async function() {
    const beforeStop = vi.fn();
    const onStop = vi.fn();
    const TestApplication = Application.extend({ onBeforeStop: beforeStop, onStop });
    const app = new TestApplication({ region: '#application-root' });
    const view = new RootView();

    app.showView(view);

    expect(await app.stop()).toBe(true);
    expect(beforeStop).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
    expect(view.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();

    await app.destroy();
  });

  for (const lifecycleState of ['stopped', 'running']) {
    it(`throws and releases its root when ${ lifecycleState } root teardown throws`, async function() {
      const error = new Error('root destroy failed');
      const onBeforeDestroy = vi.fn();
      onBeforeDestroy.mockImplementationOnce(() => { throw error; });
      const app = new Application({ region: '#application-root' });
      const view = new (RootView.extend({ onBeforeDestroy }))();

      if (lifecycleState === 'running') {
        await app.start();
      }
      app.showView(view);

      try {
        await app.stop();
        throw new Error('Expected stop to throw.');
      } catch (actualError) {
        expect(actualError).to.equal(error);
      }

      expect(app.isRunning()).toBe(false);
      expect(app.getView()).toBeUndefined();
      expect(app.getRegion().hasView()).toBe(false);

      view.destroy();
      await app.destroy();
    });
  }

  it('completes terminal destruction requested during root cleanup', async function() {
    const app = new Application({ region: '#application-root' });
    const view = new RootView();
    let destroy;

    view.on('destroy', () => {
      destroy = app.destroy();
    });
    await app.start();
    app.showView(view);

    expect(await app.stop()).toBe(true);
    expect(await destroy).toBe(true);
    expect(app.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();
  });

  it('tears down the prior root View before restart shows a new one', async function() {
    const views = [];
    const TestApplication = Application.extend({
      region: '#application-root',
      onStart() {
        const view = new RootView();
        views.push(view);
        this.showView(view);
      }
    });
    const app = new TestApplication();

    await app.start();
    const firstView = app.getView();

    expect(await app.restart()).toBe(true);
    expect(firstView.isDestroyed()).toBe(true);
    expect(views).to.have.length(2);
    expect(app.getView()).to.equal(views[1]);

    await app.destroy();
  });

  it('retains an externally shown root View when restarting an Application-created Region', async function() {
    const starts = [];
    const TestApplication = Application.extend({
      region: '#application-root',
      onStart() { starts.push(this.getView()); }
    });
    const app = new TestApplication();
    const view = new RootView();

    app.getRegion().show(view);

    expect(await app.restart()).toBe(true);
    expect(view.isDestroyed()).toBe(false);
    expect(starts).to.deep.equal([undefined]);

    await app.destroy();
  });

  it('destroys a constructed Region and releases its root View ownership', async function() {
    const app = new Application({ region: '#application-root' });
    const region = app.getRegion();
    const view = new RootView();

    app.showView(view);

    expect(await app.destroy()).toBe(true);
    expect(view.isDestroyed()).toBe(true);
    expect(region.isDestroyed()).toBe(true);
    expect(app.getRegion()).toBeUndefined();
    expect(app.getView()).toBeUndefined();
  });

  for (const failure of ['channelName', 'initialize', 'createState', 'stateEvents']) {

    it(`releases its supplied Region when ${ failure } throws`, function() {
      const error = new Error(`${ failure } failed`);
      const region = new Region({ el: '#application-root' });
      const BrokenApplication = Application.extend({
        stateEvents: failure === 'createState' ? { change() {} } : undefined,
        [failure]() { throw error; }
      });

      expect(() => new BrokenApplication({ region })).to.throw(error);
      expect(region.isDestroyed()).toBe(false);
      region.destroy();
    });
  }

  it('preserves an externally shown View and its borrowed Region', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const view = new RootView();

    region.show(view);

    expect(await app.destroy()).toBe(true);
    expect(view.isDestroyed()).toBe(false);
    expect(region.isDestroyed()).toBe(false);
    expect(app.getRegion()).toBeUndefined();
    expect(app.getView()).toBeUndefined();

    view.destroy();
    region.destroy();
  });

  it('does not mount a root View once terminal teardown begins', async function() {
    const region = new Region({ el: '#application-root' });
    const lateView = new RootView();
    const TestApplication = Application.extend({
      onBeforeDestroy() {
        expect(this.getView()).toBeUndefined();
        expect(this.showView(lateView)).to.equal(lateView);
      }
    });
    const app = new TestApplication({ region });

    expect(await app.destroy()).toBe(true);
    expect(region.hasView()).toBe(false);
    expect(lateView.isRendered()).toBe(false);
    expect(app.showView(lateView)).to.equal(lateView);
    expect(region.hasView()).toBe(false);

    lateView.destroy();
    region.destroy();
  });

  it('shares reentrant lifecycle calls during direct root teardown', async function() {
    const app = new Application({ region: '#application-root' });
    const view = new RootView();
    let stop;
    let destroy;

    view.on('destroy', () => {
      stop = app.stop();
      destroy = app.destroy();
    });
    app.showView(view);

    expect(await app.destroy()).toBe(true);
    expect(await stop).toBe(true);
    expect(await destroy).toBe(true);
    expect(app.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();
  });

  it('can stop from external Region teardown without emptying the host twice', async function() {
    const region = new Region({ el: '#application-root' });
    const app = new Application({ region });
    const view = new RootView();
    let stopped;
    view.on('before:destroy', () => { stopped = app.stop(); });
    app.showView(view);

    region.empty();

    expect(await stopped).toBe(true);
    expect(view.isDestroyed()).toBe(true);
    expect(app.getView()).toBeUndefined();
    expect(region.currentView).toBeUndefined();
    await app.destroy();
    region.destroy();
  });

  it('preserves an external replacement in a borrowed Region when construction fails', function() {
    const region = new Region({ el: '#application-root' });
    const root = new RootView();
    const replacement = new RootView();
    const failure = new Error('owner initialization failed');
    const Owner = Application.extend({
      initialize() {
        this.showView(root);
        region.show(replacement);
        throw failure;
      }
    });

    try {
      expect(() => new Owner({ region })).to.throw(failure);
      expect(root.isDestroyed()).toBe(true);
      expect(region.currentView).to.equal(replacement);
      expect(replacement.isDestroyed()).toBe(false);
      expect(region.isDestroyed()).toBe(false);
    } finally {
      region.destroy();
    }
  });

});

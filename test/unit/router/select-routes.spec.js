// @vitest-environment jsdom
import assert from 'node:assert/strict';
import { afterEach, test } from 'vitest';
import { Application, Region, View } from 'marionette';
import { Router, RouteApplication, memoryDriver, routeTable } from '@mnjs/router';

const owners = [];
const own = owner => { owners.push(owner); return owner; };
afterEach(() => {
  for (const owner of owners.splice(0).reverse()) { owner.destroy(); }
});

async function boot(Owner) {
  const driver = memoryDriver({ url: 'https://routes.test/elsewhere' });
  const router = own(new Router({ driver }));
  const owner = own(new Owner());
  owner.mountRoutes(router);
  await owner.start();
  await router.start();
  await router.getInitialDispatch();
  return { owner, router, driver };
}

test('looks up a plain child added after routes are mounted and the owner is running', async() => {
  const Owner = RouteApplication.extend({
    routes: { '/list/:id': { name: 'list', select: 'runtime', meta: { isList: true } } },
  });
  const { owner, router } = await boot(Owner);
  const args = [];
  const Child = Application.extend({ onStart(app, options) { args.push(options.id); } });
  const child = new Child();
  owner.addChildApp('runtime', child);
  assert.equal(router.url('list', { id: 'one' }), '/list/one');
  assert.equal(await router.navigate('list', { id: 'one' }).finished, true);
  assert.equal(router.getCurrent().meta.isList, true);
  assert.equal(owner.getCurrent(), child);
  assert.deepEqual(args, ['one']);
});

test('compiles without running factories; dispatch supports a factory-provided child', async() => {
  let factories = 0;
  const Child = Application.extend({});
  const Owner = RouteApplication.extend({
    routes: [{ path: '/list', name: 'list', select: 'list' }],
    childApps() { factories++; return { list: Child }; },
  });
  assert.equal(routeTable(Owner)[0].name, 'list');
  assert.equal(factories, 0);
  const { owner, router } = await boot(Owner);
  await router.navigate('list').finished;
  assert.equal(owner.getCurrent(), owner.getChildApp('list'));
  assert.equal(factories, 1);
});

test('reuses one selected route by its own path params and supports explicit restart', async() => {
  const scopes = [];
  const starts = [];
  const Page = Application.extend({ onStart(app, { id, scope }) { starts.push([id, scope]); } });
  const Group = RouteApplication.extend({
    childApps: { page: Page },
    routes: {
      'items/:id': { name: 'item', select: 'page' },
      'fresh/:id': { name: 'fresh', select: 'page', restart: true },
    },
    onStart(app, { scope }) { this.scope = scope; scopes.push(scope); },
    childRouteOptions() { return { scope: this.scope }; },
  });
  const Owner = RouteApplication.extend({
    childApps: { group: Group },
    routes: { ':scope': { mount: 'group' } },
  });
  const { router } = await boot(Owner);
  assert.equal(router.url('item', { scope: 'blue', id: 'one' }), '/blue/items/one');
  await router.navigate('item', { scope: 'blue', id: 'one' }).finished;
  assert.equal(await router.refresh(), true);
  await router.navigate('fresh', { scope: 'blue', id: 'one' }).finished;
  assert.equal(await router.refresh(), true);
  await router.navigate('/blue/fresh/one?new=1').finished;
  await router.navigate('item', { scope: 'green', id: 'one' }).finished;
  assert.deepEqual(scopes, ['blue', 'green']);
  assert.deepEqual(starts, [['one', 'blue'], ['one', 'blue'], ['one', 'blue'], ['one', 'blue'], ['one', 'green']]);
});

test('retains a selected child on query changes and refresh without reapplying start options', async() => {
  const starts = [];
  const stops = [];
  const queries = [];
  const ready = [];
  const List = Application.extend({
    onStart(app, options) { starts.push([options.id, options.query]); },
    onStop() { stops.push('list'); },
  });
  const Feature = RouteApplication.extend({
    childApps: { list: List, manual: Application },
    routes: {
      'items/:id': { select: 'list', name: 'items' },
      home: { name: 'home', handler() { stops.push('home'); } },
    },
    childRouteOptions(match) {
      const query = match.url.search;
      queries.push(query);
      return { query };
    },
  });
  const { owner, router, driver } = await boot(Feature);
  router.on('route:ready', ({ name }) => ready.push(name));
  await router.navigate('/items/one?a=1').finished;
  await router.navigate('/items/one?a=2').finished;
  assert.equal(await router.refresh(), true);
  await driver.navigate('/items/one?a=2#notes').finished;
  assert.equal(new URL(driver.currentEntry.url).hash, '#notes');
  assert.deepEqual(ready, ['items', 'items', 'items']);
  assert.deepEqual(queries, ['?a=1', '?a=2', '?a=2']);
  assert.deepEqual(starts, [['one', '?a=1']]);
  await router.navigate('/items/two?a=3').finished;
  await router.navigate('home').finished;
  assert.deepEqual(starts, [['one', '?a=1'], ['two', '?a=3']]);
  assert.deepEqual(stops, ['list', 'list', 'home']);
  assert.equal(owner.getCurrent(), null);
  await owner.switchTo('manual');
  await router.refresh();
  assert.equal(owner.getCurrent(), owner.getChildApp('manual'));
});

test('uses the same default and named Regions as mounts', async() => {
  const seen = [];
  const region = own(new Region({ el: document.createElement('div') }));
  const view = new View({
    template: () => '<div class="inner"></div>',
    regions: { inner: '.inner' },
  });
  const Child = Application.extend({ onStart() { seen.push(this.getRegion()); } });
  const Owner = RouteApplication.extend({
    childApps: { first: Child, second: Child },
    routes: {
      first: { select: 'first', name: 'first' },
      second: { select: 'second', name: 'second', region: 'inner' },
    },
    onStart() { this.showView(view); },
    handleRouteError(error, match, context) { seen.push([error.message, context]); },
  });
  const Bound = Owner.extend({ region });
  const { router } = await boot(Bound);
  await router.navigate('first').finished;
  await router.navigate('second').finished;
  assert.equal(seen[0], region);
  assert.equal(seen[1], view.getRegion('inner'));
});

test('reports an absent child at dispatch but allows a route app as an ordinary page', async() => {
  const seen = [];
  const Owner = RouteApplication.extend({
    childApps: { subtree: RouteApplication.extend({}) },
    routes: {
      missing: { select: 'unknown', name: 'missing' },
      subtree: { select: 'subtree', name: 'subtree' },
    },
    handleRouteError(error, match, context) { seen.push([error.message, context]); },
  });
  const { router, owner } = await boot(Owner);
  await router.navigate('missing').finished;
  await router.navigate('subtree').finished;
  assert.match(seen[0][0], /Child application "unknown" is not registered/);
  assert.equal(owner.getCurrent(), owner.getChildApp('subtree'));
  assert.deepEqual(seen.map(row => row[1]), [
    { select: 'unknown', mount: undefined, phase: 'start' },
  ]);
});

test('ignores a late start failure from a superseded terminal route', async() => {
  const entered = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const ready = [];
  const errors = [];
  const Slow = Application.extend({ prepareStart() { entered.resolve(); return pending.promise; } });
  const Owner = RouteApplication.extend({
    childApps: { slow: Slow, fast: Application },
    routes: {
      slow: { select: 'slow', name: 'slow' },
      fast: { select: 'fast', name: 'fast' },
    },
    handleRouteError(error) { errors.push(error); },
  });
  const { owner, router } = await boot(Owner);
  router.on('route:ready', match => ready.push(match.name));
  const obsolete = router.navigate('slow');
  await entered.promise;
  assert.equal(await router.navigate('fast').finished, true);
  pending.reject(new Error('stale failure'));
  assert.equal(await obsolete.finished, false);
  assert.equal(owner.getCurrent(), owner.getChildApp('fast'));
  assert.deepEqual(ready, ['fast']);
  assert.deepEqual(errors, []);
});

test('rejects ambiguous selections but allows redirect guards', async() => {
  const valid = { select: 'list', name: 'list' };
  for (const change of [{ mount: 'list' }, { handler: 'show' }, { children: [] }]) {
    assert.throws(() => routeTable({ routes: { list: { ...valid, ...change } } }), /cannot combine select/);
  }

  const Owner = RouteApplication.extend({
    childApps: { list: Application },
    routes: {
      list: { ...valid, redirect: match => match.query.has('skip') ? { name: 'home' } : undefined },
      home: { name: 'home' },
    },
  });
  const { owner, router } = await boot(Owner);
  await router.navigate('list').finished;
  assert.equal(owner.getCurrent(), owner.getChildApp('list'));
  await router.navigate('/list?skip').finished;
  assert.equal(router.getCurrent().name, 'home');
  assert.equal(owner.getCurrent(), null);
});

test('restarts a shared child for a distinct named route and retains the same redirect destination', async() => {
  const starts = [];
  const options = [];
  const Page = Application.extend({
    onStart(_app, { id, presentation }) { starts.push([id, presentation]); },
  });
  const Owner = RouteApplication.extend({
    childApps: { page: Page },
    routes: {
      '/items/:id': { name: 'item', select: 'page' },
      '/details/:id': { name: 'detail', select: 'page' },
      '/old/:id': { name: 'old', redirect: { name: 'detail' } },
    },
    childRouteOptions({ name }) { options.push(name); return { presentation: name }; },
  });
  const { owner, router } = await boot(Owner);
  const page = owner.getChildApp('page');

  await router.navigate('item', { id: 'one' }).finished;
  await router.navigate('detail', { id: 'one' }).finished;
  assert.equal(owner.getCurrent(), page);
  assert.deepEqual(starts, [['one', 'item'], ['one', 'detail']]);

  await router.navigate('old', { id: 'one' }).finished;
  assert.equal(router.getCurrent().name, 'detail');
  await router.navigate('/details/%6Fne').finished;
  assert.deepEqual(options, ['item', 'detail', 'detail', 'detail']);
  assert.deepEqual(starts, [['one', 'item'], ['one', 'detail']]);
});

test('restarts the same child when switching between a mount and a terminal selection', async() => {
  const rendered = [];
  const Page = RouteApplication.extend({
    routes: { '': { name: 'nested', handler() { rendered.push('nested'); } } },
    onStart(_app, { id, mode }) { rendered.push([id, mode]); },
    onStop() { rendered.push('stop'); },
  });
  const Owner = RouteApplication.extend({
    childApps: { page: Page },
    routes: {
      'nested/:id': { mount: 'page' },
      'leaf/:id': { select: 'page', name: 'leaf' },
    },
    childRouteOptions(match) { return { mode: match.name }; },
  });
  const { owner, router } = await boot(Owner);
  const page = owner.getChildApp('page');
  await router.navigate('nested', { id: 'one' }).finished;
  await router.navigate('leaf', { id: 'one' }).finished;
  assert.equal(owner.getCurrent(), page);
  assert.deepEqual(rendered, [['one', 'nested'], 'nested', 'stop', ['one', 'leaf']]);
  await router.navigate('nested', { id: 'one' }).finished;
  assert.equal(owner.getCurrent(), page);
  assert.deepEqual(rendered, [
    ['one', 'nested'], 'nested', 'stop', ['one', 'leaf'], 'stop', ['one', 'nested'], 'nested',
  ]);
});

test('matches mount completion when the still-current child stops during startup', async() => {
  const Stops = Application.extend({ prepareStart() { this.stop(); } });
  const Owner = RouteApplication.extend({
    childApps: { stops: Stops },
    routes: { stops: { name: 'stops', select: 'stops' } },
  });
  const { owner, router } = await boot(Owner);
  const ready = [];
  router.on('route:ready', match => ready.push(match.name));
  assert.equal(await router.navigate('stops').finished, true);
  assert.equal(owner.getChildApp('stops').isRunning(), false);
  assert.deepEqual(ready, ['stops']);
});

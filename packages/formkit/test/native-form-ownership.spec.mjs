import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it, vi } from 'vitest';
import { createMarionette, Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('reports destruction of every structural and parked Core node', () => {
  const view = testResource(new View({tagName: 'form', template: ()=>' <div class="host"></div>'}));
  const form = attachFormKit(view);
  const parent = form.group('parent');
  const adjacent = ['a','b','c'].map(name=>parent.group(name));
  const list = adjacent[1].list('nested');
  const rowView = testResource(new View({template: false}));
  const row = list.row(rowView,'row');
  const editor = adjacent[2].field({name: 'parked'});
  const onIgnoredDestroy = vi.fn();
  const ignored = adjacent[0].field({name: 'ignored',ignore: true,onNode: node=>node.on('destroyed',onIgnoredDestroy)});
  expect(form.node.at('parent.c.parked')).toBeUndefined();
  view.render();
  const slot = testResource(new Region({ el: view.el.querySelector('.host') }));
  ignored.render();
  slot.show(editor);
  const snapshot = [
    form.node, parent.node, ...adjacent.map(x => x.node), list.node, row.node, form.node.at('parent.c.parked')
  ];
  const order = [];
  snapshot.forEach((node, index) => node.on('destroyed', () => order.push(index)));
  expect(slot.detachView()).toBe(editor);
  expect(editor.isDestroyed()).toBe(false);

  rowView.destroy();
  expect(order).toEqual([6]);
  expect(()=>row.field({name: 'tooLate'})).toThrow(/released/);
  view.destroy();
  expect(ignored.isDestroyed()).toBe(true);
  expect(editor.isDestroyed()).toBe(true);
  expect(onIgnoredDestroy).toHaveBeenCalledTimes(1);
  expect(order.slice().sort((a,b)=>a - b)).toEqual(snapshot.map((_,i)=>i));
  expect(order.at(-1)).toBe(0);
  expect(form.node.children).toHaveLength(0);
  expect(()=>adjacent[1].group('tooLate')).toThrow(/released/);
  expect(()=>adjacent[1].schema([])).toThrow(/released/);
  slot.destroy();
});

it('uses the connected form element id, emits Core mounted once and never schedules legacy redraw', async() => {
  const el = testHost(document.createElement('form'));
  el.id = 'already-on-page';
  document.body.append(el);
  const view = testResource(new View({el,template: false}));
  const mounted = vi.fn();
  try {
    expect(view.isAttached()).toBe(true);
    expect(()=>attachFormKit(view,{formProps: {id: 'contradiction'}})).toThrow(/must match/);
    const form = attachFormKit(view);
    form.node.on('mounted',mounted);
    expect(form.node.props.id).toBe(el.id);
    form.node.emit('schema');
    await Promise.resolve();
    expect(mounted).toHaveBeenCalledTimes(1);
    view.trigger('attach');
    expect(mounted).toHaveBeenCalledTimes(1);
  } finally {view.destroy();el.remove();}
});

it.each([
  { elementId: 'existing-form', suppliedId: '', expected: 'existing-form' },
  { elementId: '', suppliedId: 'configured-form', expected: 'configured-form' },
])('uses the element id or supplies it from formProps: %j', ({ elementId, suppliedId, expected }) => {
  const view = testResource(new View({ tagName: 'form', template: false }));
  view.el.id = elementId;
  const form = attachFormKit(view, { formProps: { id: suppliedId } });
  expect(view.el.id).toBe(expected);
  expect(form.node.props.id).toBe(expected);
});

it('synchronizes the generated form id when mounted into a known ShadowRoot', () => {
  const outer = testHost(document.createElement('div'));
  document.body.append(outer);
  const shadow = outer.attachShadow({mode: 'open'});
  const host = testHost(document.createElement('div'));
  shadow.append(host);
  const region = testResource(new Region({el: host}));
  const view = testResource(new View({tagName: 'form',template: false}));
  const form = attachFormKit(view,{domRoot: shadow});
  try {
    region.show(view);
    expect(view.el.id).toBeTruthy();
    expect(view.el.id).toBe(form.node.props.id);
    expect(view.el.getRootNode()).toBe(shadow);
    expect(shadow.getElementById(form.node.props.id)).toBe(view.el);
  } finally {region.destroy();outer.remove();}
});

it('uses the isolated Marionette runtime for generated child Views', () => {
  const runtime = createMarionette();
  const appHost = testHost(document.createElement('main'));
  document.body.append(appHost);
  const owner = testResource(new runtime.View({
    tagName: 'form',
    template: () => '<div class="field"></div><div class="layout"></div>',
    regions: { field: '.field', layout: '.layout' },
  }));
  const root = testResource(new runtime.Region({ el: appHost }));
  expect(() => attachFormKit(owner)).toThrow(/same Marionette runtime/);
  const form = attachFormKit(owner, { runtime });
  try {
    root.show(owner);
    const field = owner.showChildView('field', form.field({ name: 'answer' }));
    const fragment = owner.showChildView('layout', form.schema({ $el: 'p', children: 'Details' }));
    expect(field).toBeInstanceOf(runtime.View);
    expect(fragment).toBeInstanceOf(runtime.View);
    expect(root).toBeInstanceOf(runtime.Region);
    expect(owner.getRegion('field')).toBeInstanceOf(runtime.Region);
    expect(field.Dom).toBe(owner.Dom);
    expect(fragment.Dom).toBe(owner.Dom);
    expect(fragment.el.textContent).toBe('Details');
  } finally {
    root.destroy();
    appHost.remove();
  }
});

it('composes a form View with its own DataApi and keeps the runtime and DOM boundary', async() => {
  const runtime = createMarionette();
  const { DomApi } = runtime;
  const serialize = vi.fn(model => ({ title: model.displayName }));
  const Owner = runtime.View.extend({
    tagName: 'form',
    template: ({ title }) => `<h2>${title}</h2><div class="field"></div>`,
    regions: { field: '.field' },
  }).setDataApi({ serialize });
  const model = { displayName: 'Claim review' };
  const owner = testResource(new Owner({ model }));
  const wrongDom = new (Owner.extend({}).setDomApi({
    createElement(tag) { return DomApi.createElement.call(this, tag); },
  }))();
  const host = testHost(document.createElement('main'));
  document.body.append(host);
  const region = testResource(new runtime.Region({ el: host }));
  const onSubmit = vi.fn();
  try {
    expect(owner.Data).not.toBe(runtime.View.prototype.Data);
    expect(owner.Dom).toBe(runtime.View.prototype.Dom);
    expect(() => attachFormKit(owner)).toThrow(/same Marionette runtime/);
    expect(() => attachFormKit(wrongDom, { runtime })).toThrow(/same Marionette runtime/);

    const form = attachFormKit(owner, { runtime, onSubmit });
    region.show(owner);
    const field = owner.showChildView('field', form.field({ name: 'decision', defaultValue: 'ready' }));
    expect(serialize).toHaveBeenCalledWith(model);
    expect(owner.el.querySelector('h2').textContent).toBe('Claim review');
    expect(field).toBeInstanceOf(runtime.View);
    expect(field.Dom).toBe(owner.Dom);
    await form.submit(new Event('submit', { cancelable: true }));
    expect(onSubmit.mock.calls[0][0]).toEqual({ decision: 'ready' });
    region.empty();
    expect(field.isDestroyed()).toBe(true);
    expect(form.node.children).toHaveLength(0);
  } finally {
    region.destroy();
    owner.destroy();
    wrongDom.destroy();
    host.remove();
  }
});

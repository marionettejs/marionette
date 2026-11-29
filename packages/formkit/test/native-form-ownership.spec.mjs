import { expect, it, vi } from 'vitest';
import { createMarionette, Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('destroys every structural and parked Core node once without walking live children', () => {
  const view = new View({tagName: 'form', template: ()=>' <div class="host"></div>'});
  const form = attachFormKit(view);
  const parent = form.group('parent');
  const adjacent = ['a','b','c'].map(name=>parent.group(name));
  const list = adjacent[1].list('nested');
  const rowView = new View({template: false});
  const row = list.row(rowView,'row');
  const editor = adjacent[2].field({name: 'parked'});
  const onIgnoredDestroy = vi.fn();
  const ignored = adjacent[0].field({name: 'ignored',ignore: true,onNode: node=>node.on('destroyed',onIgnoredDestroy)});
  expect(form.node.at('parent.c.parked')).toBeUndefined();
  view.render();
  const slot = new Region({ el: view.el.querySelector('.host') });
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
  const el = document.createElement('form');
  el.id = 'already-on-page';
  document.body.append(el);
  const view = new View({el,template: false});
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

it('synchronizes generated form id and configures a known ShadowRoot before plugins see it', () => {
  const outer = document.createElement('div');
  document.body.append(outer);
  const shadow = outer.attachShadow({mode: 'open'});
  const host = document.createElement('div');
  shadow.append(host);
  const region = new Region({el: host});
  const view = new View({tagName: 'form',template: false});
  const observed = [];
  const form = attachFormKit(view,{domRoot: shadow,plugins: [node=>observed.push(node.props.__root)]});
  try {
    region.show(view);
    expect(view.el.id).toBeTruthy();
    expect(view.el.id).toBe(form.node.props.id);
    expect(form.node.props.__root).toBe(shadow);
    expect(observed).toEqual([shadow]);
  } finally {region.destroy();outer.remove();}
});

it('uses the isolated Marionette runtime for generated child Views', () => {
  const runtime = createMarionette();
  const appHost = document.createElement('main');
  document.body.append(appHost);
  const owner = new runtime.View({
    tagName: 'form',
    template: () => '<div class="field"></div><div class="layout"></div>',
    regions: { field: '.field', layout: '.layout' },
  });
  const root = new runtime.Region({ el: appHost });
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
  const owner = new Owner({ model });
  const wrongDom = new (Owner.extend({}).setDomApi({
    createElement(tag) { return DomApi.createElement.call(this, tag); },
  }))();
  const host = document.createElement('main');
  document.body.append(host);
  const region = new runtime.Region({ el: host });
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

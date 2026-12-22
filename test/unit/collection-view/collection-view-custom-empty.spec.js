import { describe, expect, it, onTestFinished } from 'vitest';
import { Collection, DataApi } from '@mnjs/data';
import { createMarionette } from 'marionette';
import LitHtmlDomApi from '@mnjs/adapters/dom/lit-html';
import { html } from 'lit-html';
import { createRef, ref } from 'lit-html/directives/ref.js';

function setup(withEmptyView) {
  const runtime = createMarionette();
  runtime.setDataApi(DataApi);
  runtime.setDomApi(LitHtmlDomApi);
  const host = document.body.appendChild(document.createElement('main'));
  let region;
  onTestFinished(() => {
    try { region?.destroy(); } finally { host.remove(); }
  });
  region = new runtime.Region({ el: host });

  const rowRefs = { shown: createRef(), filtered: createRef() };
  const trace = [];
  const collection = new Collection([{ name: 'shown' }, { name: 'filtered' }]);
  const Row = runtime.View.extend({
    template: ({ name }) => html`<button ${ref(rowRefs[name])}>${name}</button>`,
    onAttach() { trace.push([this.model.get('name'), 'attach']); },
    onDetach() { trace.push([this.model.get('name'), 'detach']); }
  });
  const Empty = runtime.View.extend({ template: () => html`<p>Loading</p>` });
  const List = runtime.CollectionView.extend({
    isEmpty() { return this.loading || runtime.CollectionView.prototype.isEmpty.call(this); },
    viewFilter(view) { return view.model.get('name') !== 'filtered'; }
  });
  const list = new List({ collection, childView: Row, emptyView: withEmptyView ? Empty : undefined });
  region.show(list);
  return { region, host, list, rowRefs, trace };
}

describe('CollectionView custom empty presentation', () => {
  it.each([true, false])('detaches and restores shown rows with emptyView=%s', withEmptyView => {
    const { host, list, rowRefs, trace } = setup(withEmptyView);
    const row = [...list.children][0];
    const button = host.querySelector('button');
    expect(button).toBeTruthy();
    expect(rowRefs.shown.value).toBe(button);
    expect(rowRefs.filtered.value).toBeUndefined();
    expect(trace).toEqual([['shown', 'attach']]);

    list.loading = true;
    list.filter();
    expect(row.isAttached()).toBe(false);
    expect(rowRefs.shown.value).toBeUndefined();
    expect(host.querySelector('button')).toBeNull();
    expect(host.textContent).toBe(withEmptyView ? 'Loading' : '');
    expect(trace).toEqual([['shown', 'attach'], ['shown', 'detach']]);

    list.filter();
    expect(trace).toEqual([['shown', 'attach'], ['shown', 'detach']]);

    list.loading = false;
    list.filter();
    expect([...list.children][0]).toBe(row);
    expect(row.isAttached()).toBe(true);
    expect(host.querySelector('button')).toBe(button);
    expect(rowRefs.shown.value).toBe(button);
    expect(rowRefs.filtered.value).toBeUndefined();
    expect(trace).toEqual([['shown', 'attach'], ['shown', 'detach'], ['shown', 'attach']]);
  });

  it('detaches a retained shown row when removeChildView enters custom empty presentation', () => {
    const { list, host, rowRefs } = setup(false);
    const survivor = [...list.children][0];
    list.removeFilter();
    const second = [...list.children][1];
    list.loading = true;
    list.removeChildView(second);
    expect(second.isDestroyed()).toBe(true);
    expect(survivor.isDestroyed()).toBe(false);
    expect(survivor.isAttached()).toBe(false);
    expect(rowRefs.shown.value).toBeUndefined();
    expect(host.querySelector('button')).toBeNull();
  });
});

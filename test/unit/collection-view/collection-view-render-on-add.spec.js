import { describe, expect, it, onTestFinished } from 'vitest';
import Backbone from 'backbone';
import { Collection, DataApi, Model } from '@mnjs/data';
import BackboneApi from '@mnjs/adapters/backbone';
import { createMarionette } from 'marionette';

describe.each([
  ['native', Collection, DataApi, Model],
  ['Backbone', Backbone.Collection, BackboneApi, Backbone.Model]
])('CollectionView notification-time render (%s)', (_name, CollectionClass, adapter, ModelClass) => {
  function setup(options = {}) {
    const runtime = createMarionette();
    runtime.setDataApi(adapter);
    const collection = new CollectionClass([{ id: 1, label: 'one' }]);
    const childView = runtime.View.extend({ template: ({ label }) => label });
    const list = new runtime.CollectionView({ collection, childView, ...options });
    let host; let region;
    onTestFinished(() => {
      try { region?.destroy(); } finally {
        try { list.destroy(); } finally { host?.remove(); }
      }
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    region = new runtime.Region({ el: host });
    return { collection, list, region, childView };
  }

  function verify({ collection, list }, entries) {
    collection.add(entries);
    expect(Array.from(list.el.children, row => row.textContent)).toEqual(['one', ...entries.map(entry => entry.label)]);
    expect(list.children.length).toBe(entries.length + 1);
    collection.remove(entries.map(entry => entry.id));
    expect(Array.from(list.el.children, row => row.textContent)).toEqual(['one']);
    expect(list.children.length).toBe(1);
  }

  it.each(['add', 'update'])('renders in the %s binding before reconciliation without adding duplicate rows', event => {
    const fixture = setup({ collectionEvents: { [event]: 'render' } });
    fixture.region.show(fixture.list);
    verify(fixture, [{ id: 2, label: 'two' }, { id: 3, label: 'three' }]);
  });

  it('first shows in a source add handler without adding a duplicate row', () => {
    const fixture = setup();
    fixture.collection.once('add', () => fixture.region.show(fixture.list));
    verify(fixture, [{ id: 2, label: 'two' }]);
  });

  it('adopts a manually added child when its model enters the source and removes it with the source model', () => {
    const { collection, list, region, childView: Child } = setup();
    region.show(list);
    const model = new ModelClass({ id: 2, label: 'two' });
    const manual = new Child({ model });
    list.addChildView(manual);

    collection.add(model);
    expect(list.children.length).toBe(2);
    expect(list.children.findByModel(model)).toBe(manual);
    expect([...list.el.children].map(row => row.textContent)).toEqual(['one', 'two']);
    expect(list.el.lastElementChild).toBe(manual.el);

    collection.remove(model);
    expect(list.children.findByModel(model)).toBeUndefined();
    expect(manual.isDestroyed()).toBe(true);
    expect([...list.el.children].map(row => row.textContent)).toEqual(['one']);
  });
});

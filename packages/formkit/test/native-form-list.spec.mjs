import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it, vi } from 'vitest';
import { createMarionette } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it.each([true, false])('follows source ordering with sortWithCollection:%s while retaining Views, nodes and pending edits', async(sortWithCollection) => {
  const runtime = createMarionette();
  const { CollectionView, Region, View } = runtime;
  const records = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const [first, second, third] = records;
  const listeners = new Set();
  const notify = change => {for (const listener of [...listeners]) {listener(change);}};
  runtime.setDataApi({
    key: model => model.id,
    observeCollection(collection, callback, context) {
      expect(collection).toBe(records);
      const listener = change => callback.call(context, change);listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  const submitted = vi.fn();
  const instances = new Map();
  const host = testHost(document.createElement('main'));
  document.body.append(host);
  const root = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div class="items"></div>', regions: { items: '.items' } }));
  const form = attachFormKit(owner, { runtime, onSubmit: submitted });
  const list = form.list('items');
  const Row = View.extend({
    tagName: 'li',
    template: () => '<div class="name"></div>',
    regions: { name: '.name' },
    initialize() {
      this.row = list.row(this);
      instances.set(this.model.id, this);
    },
    onRender() {
      this.showChildView('name', this.row.field({
        name: 'name', defaultValue: this.model.id, config: { delay: 150 },
      }));
    },
  });
  const List = CollectionView.extend({ tagName: 'ul', childView: Row });
  const collection = testResource(new List({ collection: records, sortWithCollection }));
  list.follow(collection);
  try {
    root.show(owner);
    owner.showChildView('items', collection);
    const view = instances.get('c');
    const node = view.row.node;
    const control = view.el.querySelector('input');
    control.value = 'Pending edit';
    control.dispatchEvent(new Event('input', { bubbles: true }));

    records.shift();
    notify({ kind: 'update', added: [], updated: [], removed: [first] });
    expect(instances.get('a').isDestroyed()).toBe(true);
    records.splice(0, 2, third, second);
    notify({ kind: 'reorder' });
    if (sortWithCollection) {expect(owner.el.querySelector('li input')).toBe(control);}
    expect(view.el.querySelector('input')).toBe(control);
    expect(list.node.children[0]).toBe(node);
    expect(node.value.name).not.toBe('Pending edit');
    await form.submit(new Event('submit', { cancelable: true }));
    expect(submitted.mock.calls[0][0]).toEqual({ items: [{ name: 'Pending edit' }, { name: 'b' }] });
    root.empty();
    expect(listeners.size).toBe(0);
    expect(form.node.children).toHaveLength(0);
  } finally {
    root.destroy();
    host.remove();
  }
});

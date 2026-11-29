import { expect, it, vi } from 'vitest';
import { createMarionette } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('follows source ordering while retaining the surviving Views, nodes and pending edits', async () => {
  const runtime = createMarionette();
  const { CollectionView, Region, View } = runtime;
  const records = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const [first, second, third] = records;
  let notify;
  runtime.setDataApi({
    key: model => model.id,
    observeCollection(collection, callback, context) {
      expect(collection).toBe(records);
      notify = change => callback.call(context, change);
      return () => {notify = undefined;};
    },
  });
  const submitted = vi.fn();
  const instances = new Map();
  const host = document.createElement('main');
  document.body.append(host);
  const root = new Region({ el: host });
  const owner = new View({ tagName: 'form', template: () => '<div class="items"></div>', regions: { items: '.items' } });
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
  const collection = new List({ collection: records });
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
    expect(owner.el.querySelector('li input')).toBe(control);
    expect(list.node.children[0]).toBe(node);
    expect(node.value.name).not.toBe('Pending edit');
    await form.submit(new Event('submit', { cancelable: true }));
    expect(submitted.mock.calls[0][0]).toEqual({ items: [{ name: 'Pending edit' }, { name: 'b' }] });
    root.empty();
    expect(notify).toBeUndefined();
    expect(form.node.children).toHaveLength(0);
  } finally {
    root.destroy();
    host.remove();
  }
});

import assert from 'node:assert/strict';

export function openForm(api, { Region, View }, { host, template = '<div data-fields></div>',
  regions = { fields: '[data-fields]' }, ...options }) {
  const owner = new View({ tagName: 'form', template: () => template, regions });
  const region = new Region({ el: host });
  try {
    const kit = api.attachFormKit(owner, options);
    region.show(owner);
    return { kit, owner, region };
  } catch (error) {
    owner.destroy();
    region.destroy();
    throw error;
  }
}

export function destroyReceipts() {
  const counts = new Map();
  return {
    watch(node) {
      if (counts.has(node)) { return; }
      counts.set(node, 0);
      node.on('destroyed', event => {
        assert.equal(event.origin, node);
        counts.set(node, counts.get(node) + 1);
      });
    },
    assertComplete(expected) {
      if (expected !== undefined) { assert.equal(counts.size, expected); }
      for (const [node, count] of counts) {
        assert.equal(count, 1, `Expected one Core destroy for ${node.name}`);
      }
    },
  };
}

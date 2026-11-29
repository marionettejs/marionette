import { expect, it } from 'vitest';
import { attachFormKit } from '@mnjs/formkit';
import { Region, View } from 'marionette';
import { openForm } from '../fixtures/native-form-consumer.mjs';

const schema = [{
  $formkit: 'group', name: 'box', children: [{
    $cmp: 'FormKitRoot', key: 'card', children: [
      { $formkit: 'text', name: 'old', key: 'old' },
      { $formkit: 'text', name: 'added', key: 'added', if: '$showAdded' },
    ],
  }],
}];

it('labels newly constructed opaque schema children programmatic while retaining ordinary edit facts', async() => {
  const host = document.body.appendChild(document.createElement('main'));
  const { kit, owner, region } = openForm({ attachFormKit }, { Region, View }, { host, values: { box: { old: 'Old' } } });
  try {
    const fragment = owner.showChildView('fields', kit.schema(schema, { data: { showAdded: false } }));
    const old = kit.node.at('box.old'), facts = [];
    kit.observeFieldCommits(fact => facts.push(fact));
    fragment.updateData({ showAdded: true });
    await kit.whenPendingEditsSettled();
    expect(kit.node.at('box.old')).toBe(old);
    expect(facts.filter(fact => fact.path.at(-1) === 'added').length).toBeGreaterThan(0);
    expect(facts.filter(fact => fact.path.at(-1) === 'added').every(fact => fact.source === 'programmatic')).toBe(true);
    expect(facts.filter(fact => fact.source === 'unknown')).toEqual([]);
    const input = kit.node.at('box.added');
    await input.input('Edited', false);
    await kit.whenPendingEditsSettled();
    expect(facts.filter(fact => fact.source === 'unknown').map(fact => fact.value)).toEqual(['Edited']);
  } finally {
    region.destroy();
    host.remove();
  }
});

import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openTestForm } from './fixtures/test-resources.mjs';

it('reads direct field named content from the form data option', async() => {
  const host = document.createElement('main');
  const { kit, owner, region } = openTestForm({ attachFormKit }, { Region, View }, {
    host, data: { explanation: 'A shared explanation' },
  });
  try {
    owner.showChildView('fields', kit.field({
      name: 'answer', help: 'Default help',
      children: { help: { $el: 'strong', children: '$explanation' } },
    }));
    await kit.whenPendingEditsSettled();
    expect(host.querySelector('strong').textContent).toBe('A shared explanation');
    expect(kit.getValues()).not.toHaveProperty('explanation');
  } finally { region.destroy(); }
});

it('updates literal slots on the Schema component and releases their owned fields', async() => {
  const host = document.createElement('main');
  const { kit, owner, region } = openTestForm({ attachFormKit }, { Region, View }, { host });
  const fragment = owner.showChildView('fields', kit.schema({
    $cmp: 'FormKitSchema',
    props: {
      '__raw__schema': ['$slots.details'],
      data: { heading: '$heading' },
      '__raw__slots': { details: [
        { $el: 'strong', children: '$heading' },
        { $formkit: 'text', name: 'answer', label: 'Answer' },
      ] },
    },
  }, { data: { heading: 'First heading' } }));
  try {
    expect(host.querySelector('strong').textContent).toBe('First heading');
    const control = host.querySelector('input');
    control.value = 'Kept answer';
    control.dispatchEvent(new Event('input', { bubbles: true }));
    await kit.whenPendingEditsSettled();
    fragment.updateData({ heading: 'Next heading' });
    expect(host.querySelector('strong').textContent).toBe('Next heading');
    expect(host.querySelector('input')).toBe(control);
    expect(kit.getValues()).toEqual({ answer: 'Kept answer' });
    owner.getRegion('fields').empty();
    expect(kit.node.children).toHaveLength(0);
    expect(host.querySelector('input')).toBeNull();
  } finally { region.destroy(); }
});

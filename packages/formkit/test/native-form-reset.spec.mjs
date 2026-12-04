import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('resets an ordinary schema form with legacy change and field-commit provenance', async() => {
  const host = testHost();
  const root = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div class="notes"></div>', regions: { notes: '.notes' } }));
  const form = attachFormKit(owner, { values: { note: 'Initial' } });
  try {
    root.show(owner);
    owner.showChildView('notes', form.schema({ $formkit: 'text', name: 'note' }));
    const node = form.node.at('note');
    const input = host.querySelector('input');
    form.setValues({ note: 'Edited' }, { notify: false });
    form.setErrors(['Save failed']);
    await form.whenPendingEditsSettled();

    const changes = [], facts = [];
    owner.on('form:change', (values, state, info) => changes.push({ values, state, info }));
    const stop = form.observeFieldCommits(fact => facts.push(fact));
    form.reset();
    await form.whenPendingEditsSettled();
    expect(form.getValues()).toEqual({ note: 'Initial' });
    expect(form.getFormState().errors).toEqual([]);
    expect(form.node.at('note')).toBe(node);
    expect(host.querySelector('input')).toBe(input);
    expect(input.value).toBe('Initial');
    expect(changes.map(({ values, info }) => [values, info])).toEqual([[{ note: 'Initial' }, { source: 'reset' }]]);
    expect(changes[0].state.errors).toEqual([]);
    expect(facts.filter(fact => fact.changed).map(fact => [fact.value, fact.source])).toEqual([['Initial', 'reset']]);

    form.reset();
    await form.whenPendingEditsSettled();
    expect(changes).toHaveLength(1);
    expect(facts.filter(fact => fact.changed)).toHaveLength(1);
    stop();
    root.empty();
    expect(() => form.reset()).not.toThrow();
    expect(changes).toHaveLength(1);
  } finally {root.destroy();host.remove();}
});

import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { createLibraryPlugin } from '@formkit/inputs';
import { attachFormKit } from '@mnjs/formkit';

// The plugin owns one actual Core group per row. Its open-source definition
// uses FormKit's public dynamic-list and default-slot behavior.
const repeatRows = {
  type: 'list',
  schema: {
    $el: 'ol',
    children: {
      $el: 'li',
      for: ['item', 'index', '$items'],
      attrs: { key: '$item' },
      children: {
        $cmp: 'FormKit',
        props: { type: 'group', index: '$index', key: '$item' },
        children: '$slots.default',
      },
    },
  },
};

it.each(['schema shorthand', 'explicit component'])('uses the plugin-owned Core row for authored default children: %s', async mode => {
  const host = testHost();
  const declaration = {
    name: 'checklist',
    dynamic: true,
    value: [{ note: 'First note' }, { note: 'Second note' }],
  };
  const RowNumber = View.extend({
    className: 'row-number',
    template: ({ number }) => String(number),
    templateContext() { return { number: this.getOption('number') }; },
  });
  const children = [
    { $cmp: 'RowNumber', props: { number: '$: $index + 1' } },
    {
      $formkit: 'text',
      name: 'note',
      label: '$: "Note " + ($index + 1)',
      attrs: { 'data-row-key': '$item' },
      config: { delay: 0 },
    },
  ];
  const schema = mode === 'schema shorthand' ?
    { $formkit: 'repeatRows', ...declaration, children } :
    { $cmp: 'FormKit', props: { type: 'repeatRows', ...declaration }, children };
  const root = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div class="fields"></div>', regions: { fields: '.fields' } }));
  const form = attachFormKit(owner, { plugins: [createLibraryPlugin({ repeatRows })] });
  try {
    root.show(owner);
    owner.showChildView('fields', form.schema(schema, { views: { RowNumber } }));
    await Promise.resolve();
    const list = form.node.at('checklist');
    const fields = () => [...owner.el.querySelectorAll('ol > li input[name="note"]')];
    const [first, second] = fields();
    const labels = () => fields().map(input => input.labels[0]?.textContent);
    expect(labels()).toEqual(['Note 1', 'Note 2']);
    const visibleNumber = input => input.closest('li').querySelector('.row-number').textContent;
    expect(fields().map(visibleNumber)).toEqual(['1', '2']);
    const [firstKey, secondKey] = fields().map(input => input.dataset.rowKey);
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBeTruthy();
    expect(firstKey).not.toBe(secondKey);
    expect(list.type).toBe('list');
    expect(list.value).toEqual(declaration.value);
    expect(fields().map(input => input.value)).toEqual(['First note', 'Second note']);
    const firstNode = list.children[0].children[0], secondNode = list.children[1].children[0];
    expect(firstNode?.parent === list.children[0]).toBe(true);
    expect(secondNode?.parent === list.children[1]).toBe(true);

    second.focus();
    second.value = 'Kept draft';
    second.setSelectionRange(2, 6);
    second.dispatchEvent(new Event('input', { bubbles: true }));
    await form.whenPendingEditsSettled();
    expect(form.getValues()).toEqual({ checklist: [{ note: 'First note' }, { note: 'Kept draft' }] });

    list.children[1].index = 0;
    await form.whenPendingEditsSettled();
    await Promise.resolve();
    expect(fields()).toEqual([second, first]);
    expect(labels()).toEqual(['Note 1', 'Note 2']);
    expect(second.labels[0].textContent).toBe('Note 1');
    expect(first.labels[0].textContent).toBe('Note 2');
    expect([visibleNumber(second), visibleNumber(first)]).toEqual(['1', '2']);
    expect(fields().map(input => input.dataset.rowKey)).toEqual([secondKey, firstKey]);
    expect(list.children[0].children[0] === secondNode).toBe(true);
    expect(list.children[1].children[0] === firstNode).toBe(true);
    expect(document.activeElement).toBe(second);
    expect([second.selectionStart, second.selectionEnd]).toEqual([2, 6]);

    await list.input([...list.value, { note: 'New note' }], false);
    await form.whenPendingEditsSettled();
    expect(fields().map(input => input.value)).toEqual(['Kept draft', 'First note', 'New note']);
    await list.input(list.value.filter(row => row.note !== 'First note'), false);
    await form.whenPendingEditsSettled();
    expect(fields().map(input => input.value)).toEqual(['Kept draft', 'New note']);
    expect(labels()).toEqual(['Note 1', 'Note 2']);
    expect(fields()[0]).toBe(second);
    expect(list.children[0].children[0] === secondNode).toBe(true);

    owner.getRegion('fields').empty();
    expect(form.node.at('checklist')).toBeUndefined();
    expect(fields()).toEqual([]);
  } finally { root.destroy(); host.remove(); }
});

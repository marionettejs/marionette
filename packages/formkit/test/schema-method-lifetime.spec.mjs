import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('keeps each schema method bound to its receiver while keyed rows refresh and move', () => {
  const seen = [];
  function click() {seen.push(this);}
  function functionOwner() {}
  functionOwner.click = click;
  const first = { id: 'first', label: 'first', click, functionOwner };
  const second = { id: 'second', label: 'second', click, functionOwner };
  const schema = { $el: 'div', for: ['row', '$rows'], attrs: { key: '$row.id', 'data-row': '$row.id' }, children: [
    { $el: 'input', attrs: { type: 'text' } },
    { $el: 'button', attrs: {
      type: 'button', 'aria-label': '$row.label.toUpperCase()', onClick: '$row.click',
      onDblclick: '$row.functionOwner.click', onMouseup: '$row.label.toUpperCase',
    } },
  ] };
  const host = document.body.appendChild(document.createElement('main'));
  const root = new Region({ el: host });
  const owner = new View({ tagName: 'form', template: () => '<div class="panel"></div>', regions: { panel: '.panel' } });
  const form = attachFormKit(owner);
  try {
    root.show(owner);
    const panel = owner.showChildView('panel', form.schema(schema, { data: { rows: [first, second] } }));
    const button = panel.el.querySelector('[data-row="second"] button');
    const input = panel.el.querySelector('[data-row="second"] input');
    const add = vi.spyOn(button, 'addEventListener'), remove = vi.spyOn(button, 'removeEventListener');
    input.focus();
    input.value = 'Draft';
    input.setSelectionRange(1, 3);
    for (let index = 0; index < 4; index++) {
      panel.updateData({ rows: index % 2 ? [first, second] : [second, { ...first }] });
      button.click();
      button.dispatchEvent(new MouseEvent('dblclick'));
      button.dispatchEvent(new MouseEvent('mouseup'));
    }
    expect(button.getAttribute('aria-label')).toBe('SECOND');
    expect(seen).toHaveLength(8);
    expect(seen.every((receiver, index) => receiver === (index % 2 ? functionOwner : second))).toBe(true);
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(panel.el.querySelector('[data-row="second"] input')).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('Draft');
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);

    const replaced = { ...second, label: 'new second' };
    panel.updateData({ rows: [replaced, first] });
    expect(panel.el.querySelector('[data-row="second"] button')).toBe(button);
    expect(button.getAttribute('aria-label')).toBe('NEW SECOND');
    button.click();
    expect(seen.at(-1)).toBe(replaced);
  } finally { root.destroy(); host.remove(); }
});

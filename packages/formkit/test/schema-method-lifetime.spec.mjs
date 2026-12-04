import { testResource, testHost } from './fixtures/test-resources.mjs';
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
  const host = testHost();
  const root = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div class="panel"></div>', regions: { panel: '.panel' } }));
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

it('keeps plain paths local to nested keyed rows and still evaluates compound expressions', () => {
  const north = { id: 'north', title: 'North', rows: [{ id: 'shared', label: 'East' }, { id: 'other', label: 'West' }] };
  const south = { id: 'south', title: 'South', rows: [{ id: 'shared', label: 'Coast' }] };
  const schema = {
    $el: 'section', for: ['panel', '$panels'], attrs: { key: '$panel.id', 'data-panel': '$panel.id' }, children: {
      $el: 'output', for: ['row', 'position', '$panel.rows'], attrs: { key: '$row.id', 'data-row': '$row.id' },
      children: ['$panel.title', '/', '$row.label', '/', '$: $position + 1', '/', '$row.label + $row.label'],
    },
  };
  const data = panels => ({ panels, panel: { title: 'outside' }, row: { label: 'outside' } });
  const host = testHost();
  const region = testResource(new Region({ el: host }));
  const view = testResource(new View({ tagName: 'form', template: () => '<div class="layout"></div>', regions: { layout: '.layout' } }));
  const form = attachFormKit(view);
  try {
    region.show(view);
    const layout = view.showChildView('layout', form.schema(schema, { data: data([north, south]) }));
    const northRow = layout.el.querySelector('[data-panel="north"] [data-row="shared"]');
    const southRow = layout.el.querySelector('[data-panel="south"] [data-row="shared"]');
    const output = () => [...layout.el.querySelectorAll('output')].map(el => el.textContent);
    expect(output()).toEqual(['North/East/1/EastEast', 'North/West/2/WestWest', 'South/Coast/1/CoastCoast']);

    layout.updateData(data([
      { ...south, rows: [{ ...south.rows[0], label: 'Bay' }] },
      { ...north, title: 'Updated', rows: [north.rows[1], north.rows[0]] },
    ]));
    expect(output()).toEqual(['South/Bay/1/BayBay', 'Updated/West/1/WestWest', 'Updated/East/2/EastEast']);
    expect(layout.el.querySelector('[data-panel="north"] [data-row="shared"]')).toBe(northRow);
    expect(layout.el.querySelector('[data-panel="south"] [data-row="shared"]')).toBe(southRow);
  } finally {
    region.destroy();
    host.remove();
  }
});

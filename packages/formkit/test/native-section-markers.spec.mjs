import { expect, it, vi } from 'vitest';
import { createMarionette, Region, View } from 'marionette';
import { html } from '@mnjs/html';
import { HtmlDomApi } from '@mnjs/html/marionette';
import { attachFormKit } from '../src/index.mjs';
import { renderSections } from '../src/schema/section-renderer.mjs';

const countComments = root => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  let total = 0;
  while (walker.nextNode()) {total++;}
  return total;
};

it('renders stock inputs as owned Views and destroys their nodes', () => {
  const fields = [
    {name: 'text',type: 'text',label: 'Text'},
    {name: 'notes',type: 'textarea',label: 'Notes'},
    {name: 'choice',type: 'select',label: 'Choice',options: ['One','Two']},
    {name: 'options',type: 'radio',label: 'Options',options: ['One','Two']},
    {name: 'checks',type: 'checkbox',label: 'Checks',options: ['One','Two']},
  ];
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({el: host});
  const form = new View({
    tagName: 'form',template: ()=>fields.map(({name})=>`<div data-field="${name}"></div>`).join(''),
    regions: Object.fromEntries(fields.map(({name})=>[name,`[data-field="${name}"]`])),
  });
  const kit = attachFormKit(form);
  try {
    region.show(form);
    for (const spec of fields) {
      const child = form.showChildView(spec.name, kit.field(spec));
      expect(child.el.querySelector('input,select,textarea')).not.toBeNull();
    }
    expect(kit.node.children).toHaveLength(fields.length);
    region.empty();
    expect(kit.node.children).toHaveLength(0);
    expect(host.childNodes).toHaveLength(0);
  } finally {region.destroy();host.remove();}
});

it('switches conditional and dynamic branches without touching siblings or leaking markers', () => {
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({el: host});
  const form = new View({tagName: 'form',template: ()=>'<div class="slot"></div>',regions: {slot: '.slot'}});
  const kit = attachFormKit(form);
  try {
    region.show(form);
    const fragment = kit.schema([
      {$el: 'button',attrs: {id: 'before'},children: 'Before'},
      {if: '$live',then: {$el: '$tag',attrs: {id: 'switch'},children: ['One',{$el: 'span',children: 'Two'}]},else: {$el: 'p',attrs: {id: 'placeholder'},children: 'Empty'}},
      {$el: 'button',attrs: {id: 'after'},children: 'After'},
    ],{data: {live: true,tag: 'div'}});
    form.showChildView('slot',fragment);
    const before = host.querySelector('#before'),after = host.querySelector('#after');
    before.focus();
    expect(host.querySelector('#switch').tagName).toBe('DIV');
    fragment.updateData({live: true,tag: 'p'});
    expect(host.querySelector('#switch').tagName).toBe('P');
    fragment.updateData({live: false,tag: 'p'});
    expect(host.querySelector('#switch')).toBeNull();
    expect(host.querySelector('#placeholder')).not.toBeNull();
    expect(host.querySelector('#before')).toBe(before);
    expect(host.querySelector('#after')).toBe(after);
    expect(document.activeElement).toBe(before);
    form.getRegion('slot').empty();
    expect(countComments(host)).toBe(0);
  } finally {region.destroy();host.remove();}
});

it.each(['default', 'html'])('uses one conditional boundary through dynamic tag changes (%s DomApi)', provider => {
  const runtime = createMarionette();
  if (provider === 'html') {runtime.setDomApi(HtmlDomApi);}
  const host = document.createElement('main');
  document.body.append(host);
  const region = new runtime.Region({ el: host });
  const form = new runtime.View({
    tagName: 'form',
    template: provider === 'html' ? () => html`<div class="slot"></div>` : () => '<div class="slot"></div>',
    regions: { slot: '.slot' },
  });
  const kit = attachFormKit(form, { runtime });
  const calls = [];
  let sibling;
  const ref = el => {
    calls.push(el?.tagName ?? null);
    if (!el) {
      sibling?.remove();
      sibling = undefined;
      return;
    }
    sibling = document.createElement('output');
    sibling.textContent = 'ref-owned';
    el.after(sibling);
  };
  try {
    region.show(form);
    const templateComments = countComments(host);
    const fragment = kit.schema([
      { $el: 'input', attrs: { id: 'before', value: 'Unsubmitted draft' } },
      { if: '$visible', then: { $el: '$tag', attrs: { ref }, children: 'Field' } },
      { $el: 'span', attrs: { id: 'after' } },
    ], { data: { visible: false, tag: 'p' } });
    form.showChildView('slot', fragment);
    const earlier = host.querySelector('#before');
    const later = host.querySelector('#after');
    const boundary = earlier.nextSibling;
    expect(boundary.nodeType).toBe(Node.COMMENT_NODE);
    expect(boundary.nextSibling).toBe(later);
    const comments = () => [...earlier.parentElement.childNodes].filter(node => node.nodeType === Node.COMMENT_NODE);
    expect(comments()).toEqual([boundary]);
    expect(calls).toEqual([]);
    earlier.focus();
    earlier.setSelectionRange(1, 5);

    fragment.updateData({ visible: true, tag: 'p' });
    expect(host.querySelectorAll('output')).toHaveLength(1);
    expect(comments()).toEqual([boundary]);
    expect(calls).toEqual(['P']);
    fragment.updateData({ visible: true, tag: 'strong' });
    expect(host.querySelector('strong')?.textContent).toBe('Field');
    expect(host.querySelectorAll('output')).toHaveLength(1);
    expect([...earlier.parentElement.children].map(element => element.localName)).toEqual(['input', 'strong', 'output', 'span']);
    fragment.updateData({ visible: false, tag: 'strong' });
    expect(host.querySelectorAll('output')).toHaveLength(0);
    expect(calls).toEqual(['P', null, 'STRONG', null]);
    expect(earlier.nextSibling).toBe(boundary);
    expect(boundary.nextSibling).toBe(later);
    expect(host.querySelector('#before')).toBe(earlier);
    expect(host.querySelector('#after')).toBe(later);
    fragment.updateData({ visible: true, tag: 'strong' });
    expect(host.querySelector('strong')?.textContent).toBe('Field');
    expect(host.querySelectorAll('output')).toHaveLength(1);
    expect(later.previousSibling).toBe(boundary);
    expect(comments()).toEqual([boundary]);
    expect(document.activeElement).toBe(earlier);
    expect([earlier.selectionStart, earlier.selectionEnd]).toEqual([1, 5]);
    form.getRegion('slot').empty();
    expect(calls).toEqual(['P', null, 'STRONG', null, 'STRONG', null]);
    expect(countComments(host)).toBe(templateComments);
    region.empty();
    expect(countComments(host)).toBe(0);
  } finally {
    region.destroy();
    host.remove();
  }
});

it('keeps one outer insertion point for a keyed schema loop and retains the focused row', () => {
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({ el: host });
  const form = new View({ tagName: 'form', template: () => '<div class="slot"></div>', regions: { slot: '.slot' } });
  const kit = attachFormKit(form, { values: { first: 'First' } });
  const schema = {
    $el: 'section', children: [
      { $el: 'b', children: 'Before' },
      { $el: 'div', for: ['name', '$names'], attrs: { key: '$name' },
        children: { $formkit: 'text', name: '$name' } },
      { $el: 'i', children: 'After' },
    ],
  };
  try {
    region.show(form);
    const fragment = form.showChildView('slot', kit.schema(schema, { data: { names: [] } }));
    const loop = fragment.el.querySelector('section');
    const [before, after] = loop.children;
    const markers = () => [...loop.childNodes].filter(child => child.nodeType === Node.COMMENT_NODE);
    expect(markers()).toHaveLength(1);

    fragment.updateData({ names: ['first', 'second'] });
    expect(markers()).toHaveLength(5); // One loop insertion point and two markers per row.
    const input = loop.querySelector('[name="first"]'), node = kit.node.at('first');
    input.focus();
    input.setSelectionRange(1, 4);
    fragment.updateData({ names: ['second', 'first'] });
    expect([...loop.querySelectorAll('input')].map(el => el.name)).toEqual(['second', 'first']);
    expect(loop.querySelector('[name="first"]')).toBe(input);
    expect(kit.node.at('first')).toBe(node);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
    expect(loop.firstElementChild).toBe(before);
    expect(loop.lastElementChild).toBe(after);

    fragment.updateData({ names: [] });
    expect([...loop.children]).toEqual([before, after]);
    expect(markers()).toHaveLength(1);
    expect(kit.node.children).toHaveLength(0);
    form.getRegion('slot').empty();
    expect(countComments(host)).toBe(0);
  } finally {
    region.destroy();
    host.remove();
  }
});

it('keeps both keyed row edges when a direct conditional hides and returns', () => {
  const host = document.body.appendChild(document.createElement('main'));
  const refs = [];
  const data = { rows: ['first', 'second'] };
  const section = renderSections({
    host, data, context: {}, schema: [
      { $el: 'b', children: 'Before' },
      { $el: 'input', for: ['name', '$rows'], if: '$name != $hidden', attrs: {
        key: '$name', name: '$name', ref: el => refs.push(el),
      } },
      { $el: 'i', children: 'After' },
    ],
  });
  const markers = () => [...host.childNodes].filter(node => node.nodeType === Node.COMMENT_NODE);
  const [before, first, second, after] = host.children;
  try {
    expect(markers()).toHaveLength(5); // The outer tail plus two owned edges per row.
    expect(refs).toEqual([first, second]);
    first.focus();
    first.value = 'Unsubmitted draft';
    first.setSelectionRange(1, 4);
    data.rows = ['second', 'first'];
    section.update();
    expect([...host.children]).toEqual([before, second, first, after]);

    const edges = markers();
    const expectSameEdges = () => {
      const current = markers();
      expect(current).toHaveLength(edges.length);
      current.forEach((edge, index) => expect(edge).toBe(edges[index]));
    };
    data.hidden = 'second';
    section.update();
    expect([...host.children]).toEqual([before, first, after]);
    expectSameEdges();
    expect(refs).toEqual([first, second, null]);

    delete data.hidden;
    section.update();
    const replacement = host.querySelector('[name="second"]');
    expect(replacement).not.toBeNull();
    expect(replacement).not.toBe(second);
    expect([...host.children]).toEqual([before, replacement, first, after]);
    expectSameEdges();
    expect(refs.at(-1)).toBe(replacement);
    expect(first.value).toBe('Unsubmitted draft');
    expect(document.activeElement).toBe(first);
    expect([first.selectionStart, first.selectionEnd]).toEqual([1, 4]);

    data.rows = [];
    section.update();
    expect([...host.children]).toEqual([before, after]);
    expect(markers()).toHaveLength(1);
    expect(markers()[0]).toBe(edges.at(-1));
    expect(refs).toEqual([first, second, null, replacement, null, null]);
    section.destroy();
    expect(host.childNodes).toHaveLength(0);
  } finally {
    section.destroy();
    host.remove();
  }
});

it('retains the stock select placeholder, options and native Save with one fewer marker per option', async() => {
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });
  const form = new View({
    tagName: 'form',
    template: () => '<div class="slot"></div><div class="secondary"></div><button type="submit">Save</button>',
    regions: { slot: '.slot', secondary: '.secondary' },
    events: { submit(event) { return kit.submit(event); } },
  });
  const submitted = vi.fn();
  const kit = attachFormKit(form, { onSubmit: submitted, values: { secondary: 'keep' } });
  try {
    region.show(form);
    form.showChildView('slot', kit.field({
      type: 'select', name: 'choice', label: 'Choice', placeholder: 'Pick one',
      options: { first: 'First', second: 'Second', third: 'Third' }, validation: 'required',
    }));
    const secondField = form.showChildView('secondary', kit.field({
      type: 'select', name: 'secondary', options: { keep: 'Keep', other: 'Other' },
    }));
    const select = host.querySelector('[name="choice"]');
    const secondary = host.querySelector('[name="secondary"]'), kept = secondary.selectedOptions[0];
    expect(kept.textContent).toBe('Keep');
    const options = [...select.options];
    expect(options.map(option => option.textContent)).toEqual(['Pick one', 'First', 'Second', 'Third']);
    expect(options[0].disabled).toBe(true);
    expect(select.selectedOptions[0]).toBe(options[0]);
    expect(countComments(select)).toBe(14); // One fewer marker per rendered option, including the placeholder.

    select.focus();
    select.value = 'second';
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    form.el.querySelector('button').click();
    await vi.waitFor(() => expect(submitted).toHaveBeenCalledTimes(1));
    expect(submitted.mock.calls[0][0]).toEqual({ choice: 'second', secondary: 'keep' });
    expect(host.querySelector('[name="choice"]')).toBe(select);
    expect(select.options).toHaveLength(options.length);
    options.forEach((option, index) => expect(select.options[index]).toBe(option));
    expect(document.activeElement).toBe(select);
    expect(select.selectedOptions[0]).toBe(options[2]);

    secondField.updateField({ options: [] });
    await vi.waitFor(() => expect(secondary.options).toHaveLength(0));
    expect(countComments(secondary)).toBe(2);
    secondField.updateField({ options: { last: 'Last' } });
    await vi.waitFor(() => expect(secondary.options[0]?.textContent).toBe('Last'));
    expect(countComments(secondary)).toBe(5);
    expect(host.querySelector('[name="secondary"]')).toBe(secondary);
    expect(host.querySelector('[name="choice"]')).toBe(select);
    expect(select.selectedOptions[0]).toBe(options[2]);
    expect(document.activeElement).toBe(select);
    region.empty();
    expect(countComments(host)).toBe(0);
    expect(kit.node.children).toHaveLength(0);
  } finally {
    region.destroy();
    host.remove();
  }
});

it('releases a prepared branch ref when a later child throws without replacing the original error', () => {
  const error = new Error('Broken child View');
  const Broken = View.extend({ template() { throw error; } });
  const refs = [];
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });
  const view = new View({ tagName: 'form', template: () => '<div class="slot"></div>', regions: { slot: '.slot' } });
  const kit = attachFormKit(view);
  const fragment = kit.schema({
    if: '$visible', then: [
      { $el: 'output', attrs: { ref: el => refs.push(el) } },
      { $cmp: 'Broken' },
    ],
  }, { data: { visible: true }, views: { Broken } });
  try {
    region.show(view);
    expect(() => view.showChildView('slot', fragment)).toThrow(error);
    expect(refs).toHaveLength(2);
    expect(refs[0].localName).toBe('output');
    expect(refs[0].isConnected).toBe(false);
    expect(refs[1]).toBeNull();
    expect(host.querySelector('output')).toBeNull();
    expect(countComments(host)).toBe(0);
  } finally {
    fragment.destroy();
    region.destroy();
    host.remove();
  }
});

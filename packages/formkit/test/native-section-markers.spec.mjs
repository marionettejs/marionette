import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '../src/index.mjs';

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

it('reuses its conditional boundary and lets a ref clean up its own sibling', () => {
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({ el: host });
  const form = new View({ tagName: 'form', template: () => '<div class="slot"></div>', regions: { slot: '.slot' } });
  const kit = attachFormKit(form);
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
    const fragment = kit.schema([
      { $el: 'span', attrs: { id: 'before' } },
      { if: '$visible', then: { $el: '$tag', attrs: { ref }, children: 'Field' } },
      { $el: 'span', attrs: { id: 'after' } },
    ], { data: { visible: false, tag: 'p' } });
    form.showChildView('slot', fragment);
    const earlier = host.querySelector('#before');
    const later = host.querySelector('#after');
    const boundary = earlier.nextSibling;
    expect(boundary.nodeType).toBe(Node.COMMENT_NODE);
    expect(boundary.nextSibling).toBe(later);
    expect(calls).toEqual([]);

    fragment.updateData({ visible: true, tag: 'p' });
    expect(host.querySelectorAll('output')).toHaveLength(1);
    expect(calls).toEqual(['P']);
    fragment.updateData({ visible: true, tag: 'strong' });
    expect(host.querySelector('strong')?.textContent).toBe('Field');
    expect(host.querySelectorAll('output')).toHaveLength(1);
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
    form.getRegion('slot').empty();
    expect(calls).toEqual(['P', null, 'STRONG', null, 'STRONG', null]);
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

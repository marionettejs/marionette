import {afterEach, expect, it} from 'vitest';
import {Region, View} from 'marionette';
import {attachFormKit} from '@mnjs/formkit';

const owners = [];
afterEach(() => {for (const region of owners.splice(0).reverse()) {region.destroy();}document.body.replaceChildren();});
const tick = async() => {for (let i = 0; i < 20; i++) {await Promise.resolve();}};
function open(options = {}) {
  const region = new Region({el: document.body.appendChild(document.createElement('main'))});owners.push(region);
  const owner = new View({tagName: 'form', template: () => '<div data-fields></div>', regions: {fields: '[data-fields]'}});
  const form = attachFormKit(owner, options);region.show(owner);
  return {form, owner, region, show: child => owner.showChildView('fields', child)};
}

it('renders literal FormKitSchema root slots and refreshes data while retaining their fields', async() => {
  const {form, owner, region, show} = open();
  const nestedSchema = [{$el: 'header', children: '$slots.heading'}, '$slots.editor'];
  const rootSlots = {
    heading: {$el: 'h2', children: '$title'},
    editor: {$formkit: 'text', name: 'answer', label: '$title', config: {delay: 0}},
  };
  const data = title => ({nestedSchema, rootSlots, content: {title}});
  const panel = show(form.schema({$cmp: 'FormKitSchema', props: {schema: '$nestedSchema', slots: '$rootSlots', data: '$content'}}, {data: data('First')}));
  const input = owner.el.querySelector('input'), heading = owner.el.querySelector('h2'), node = form.node.at('answer');
  expect(heading.textContent).toBe('First');expect(input.labels[0].textContent).toBe('First');
  input.value = 'Retained draft';input.dispatchEvent(new Event('input', {bubbles: true}));
  await form.whenPendingEditsSettled();
  panel.updateData(data('Updated'));await tick();
  expect(owner.el.querySelector('h2')).toBe(heading);expect(heading.textContent).toBe('Updated');
  expect(owner.el.querySelector('input')).toBe(input);expect(input.value).toBe('Retained draft');
  expect(input.labels[0].textContent).toBe('Updated');expect(form.node.at('answer')).toBe(node);
  region.empty();expect(form.node.children).toHaveLength(0);expect(region.el.childNodes).toHaveLength(0);
});

it('passes lexical loop aliases to a reused literal root slot', () => {
  const {form, owner, show} = open();
  const nestedSchema = {$el: 'section', for: ['row', '$rows'], attrs: {key: '$row.id'}, children: '$slots.row'};
  const rootSlots = {row: {$el: 'output', children: '$row.label + $suffix'}};
  const data = (rows, suffix) => ({nestedSchema, rootSlots, content: {rows, suffix}});
  const first = {id: 'a', label: 'Alpha'}, second = {id: 'b', label: 'Beta'};
  const panel = show(form.schema({$cmp: 'FormKitSchema', props: {schema: '$nestedSchema', slots: '$rootSlots', data: '$content'}}, {data: data([first, second], '!')}));
  const original = [...owner.el.querySelectorAll('output')];expect(original.map(el => el.textContent)).toEqual(['Alpha!', 'Beta!']);
  panel.updateData(data([second, first], '?'));
  expect([...owner.el.querySelectorAll('output')]).toEqual(original.reverse());
  expect([...owner.el.querySelectorAll('output')].map(el => el.textContent)).toEqual(['Beta?', 'Alpha?']);
});

it('returns a missing context for an unset/non-string ID and picks up a later public registration', async() => {
  const source = open();
  const {form, owner, show} = open();
  const panel = show(form.schema({$el: 'output', children: '$get($target).value || "Missing"'}, {data: {target: undefined}}));
  expect(owner.el.querySelector('output').textContent).toBe('Missing');
  panel.updateData({target: 42});expect(owner.el.querySelector('output').textContent).toBe('Missing');
  panel.updateData({target: 'late-public-field'});expect(owner.el.querySelector('output').textContent).toBe('Missing');
  source.show(source.form.field({name: 'answer', id: 'late-public-field', value: 'Registered'}));await tick();
  expect(owner.el.querySelector('output').textContent).toBe('Registered');
  source.owner.getRegion('fields').empty();await tick();expect(owner.el.querySelector('output').textContent).toBe('Missing');
});

it('retains shared registry consumers, switches targets, and releases obsolete subscriptions', async() => {
  const source = open();
  source.show(source.form.schema([
    {$formkit: 'text', name: 'left', id: 'registry-left', value: 'Left'},
    {$formkit: 'text', name: 'right', id: 'registry-right', value: 'Right'},
  ]));
  let reads = 0;
  const report = value => {reads++;return value;};
  const {form, owner, region, show} = open();
  const data = (target, first = true) => ({target, first, report});
  const panel = show(form.schema([
    {$el: 'output', if: '$first', attrs: {'data-first': true}, children: '$get($target).value'},
    {$el: 'output', attrs: {'data-retained': true}, children: '$report($get($target).value)'},
  ], {data: data('registry-left')}));
  expect(owner.el.querySelector('[data-retained]').textContent).toBe('Left');
  panel.updateData(data('registry-left', false));
  source.form.setValues({left: 'Updated left'});await tick();
  expect(owner.el.querySelector('[data-first]')).toBeNull();expect(owner.el.querySelector('[data-retained]').textContent).toBe('Updated left');
  panel.updateData(data('registry-right', false));await tick();
  expect(owner.el.querySelector('[data-retained]').textContent).toBe('Right');
  const beforeObsolete = reads;source.form.setValues({left: 'Obsolete target'});await tick();expect(reads).toBe(beforeObsolete);
  source.form.setValues({right: 'Updated right'});await tick();expect(owner.el.querySelector('[data-retained]').textContent).toBe('Updated right');
  region.empty();const beforeDestroy = reads;source.form.setValues({right: 'After destroy'});await tick();expect(reads).toBe(beforeDestroy);
});

import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { createMessage } from '@formkit/core';
import { attachFormKit, defaultConfig } from '@mnjs/formkit';
import { FormKitSummary as createSummary } from '@mnjs/formkit/components';

function open(options = {}) {
  const host = testHost();
  const root = testResource(new Region({el: host}));
  const owner = testResource(new View({tagName: 'form', template: () => '<div class="fields"></div>', regions: {fields: '.fields'}}));
  const form = attachFormKit(owner, options);root.show(owner);
  return {host, owner, form, show: child => owner.showChildView('fields', child)};
}
const tick = async() => {for (let i = 0; i < 20; i++) {await Promise.resolve();}};

it.each([NaN, Infinity, -Infinity])('rejects a non-finite schema repeat count (%s)', count => {
  const {form, show} = open();
  expect(() => show(form.schema({
    $formkit: 'text', name: '$row', for: ['row', '$count'],
  }, {data: {count}}))).toThrow('Numeric schema loop requires a non-negative integer');
});

it('resolves and updates $get in direct field sections and authored slots', async() => {
  const source = open({values: {answer: 'First'}});
  source.show(source.form.field({name: 'answer', id: 'registry-answer'}));
  const {host, form, show} = open();
  show(form.field({name: 'target', help: 'Fallback',
    sectionsSchema: {help: {$el: 'output', attrs: {'data-section': true}, children: '$get(\'registry-answer\').value'}},
    children: {suffix: {$el: 'output', attrs: {'data-slot': true}, children: '$get(\'registry-answer\').value'}},
  }));
  await tick();
  expect(host.querySelector('[data-section]').textContent).toBe('First');
  expect(host.querySelector('[data-slot]').textContent).toBe('First');
  for (const answer of ['Second', 'Third']) {
    source.form.setValues({answer});await tick();
    expect(host.querySelector('[data-section]').textContent).toBe(answer);
    expect(host.querySelector('[data-slot]').textContent).toBe(answer);
  }
  source.owner.getRegion('fields').empty();await tick();
  expect(host.querySelector('[data-section]').textContent).toBe('');
  expect(host.querySelector('[data-slot]').textContent).toBe('');
  source.form.setValues({answer: 'Replacement'});
  source.show(source.form.field({name: 'answer', id: 'registry-answer'}));await tick();
  expect(host.querySelector('[data-section]').textContent).toBe('Replacement');
  expect(host.querySelector('[data-slot]').textContent).toBe('Replacement');
});

it('keeps number and string loop keys distinct while retaining their DOM', () => {
  const {host, form, show} = open();
  const rows = [{id: 1, label: 'Number'}, {id: '1', label: 'String'}];
  const panel = show(form.schema({$el: 'output', for: ['row', '$rows'], attrs: {key: '$row.id'}, children: '$row.label'}, {data: {rows}}));
  const [number, string] = host.querySelectorAll('output');
  panel.updateData({rows: [...rows].reverse()});
  expect([...host.querySelectorAll('output')]).toEqual([string, number]);
  expect([...host.querySelectorAll('output')].map(el => el.textContent)).toEqual(['String', 'Number']);
});

it('sets and removes generic value attributes', () => {
  const {host, form, show} = open();
  const panel = show(form.schema({$el: 'div', attrs: {value: '$attribute'}}, {data: {attribute: 'first'}}));
  const element = panel.el.querySelector('[value]');
  expect(element?.getAttribute('value')).toBe('first');
  panel.updateData({attribute: 'second'});expect(element.getAttribute('value')).toBe('second');
  panel.updateData({attribute: undefined});expect(element.hasAttribute('value')).toBe(false);
  expect(host.contains(element)).toBe(true);
});

it('retains hosted Views when an already rendered schema fragment renders again', () => {
  const destroyed = vi.fn();
  const Editor = View.extend({template: () => '<input value="Original">', onDestroy: destroyed});
  const {host, form, show} = open();
  const panel = show(form.schema({$cmp: 'Editor'}, {views: {Editor}}));
  const input = host.querySelector('input');input.value = 'Draft';input.focus();
  panel.render();
  expect(host.querySelector('input')).toBe(input);expect(input.value).toBe('Draft');
  expect(document.activeElement).toBe(input);expect(destroyed).not.toHaveBeenCalled();
});

it('preserves hosted View draft and focus when computed props stay unchanged', async() => {
  const destroyed = vi.fn();
  const Editor = View.extend({
    template: ({label}) => `<input aria-label="${label}" value="Original">`,
    templateContext() {return {label: this.getOption('label')};},
    onDestroy: destroyed,
  });
  const {host, form, owner, show} = open({values: {answer: 'First'}});
  const labelFor = vi.fn(value => value === 'Third' ? 'Changed' : 'Editor');
  show(form.schema([
    {$formkit: 'text', name: 'answer', id: 'hosted-view-answer'},
    {$cmp: 'Editor', props: {label: '$labelFor($get("hosted-view-answer").value)'}},
  ], {views: {Editor}, data: {labelFor}}));
  await tick();
  const input = host.querySelector('[aria-label="Editor"]');
  expect(input).not.toBeNull();
  input.value = 'Draft';
  input.focus();
  input.setSelectionRange(2, 2);
  destroyed.mockClear();

  await form.node.at('answer').input('Second', false);
  await tick();
  expect(labelFor).toHaveBeenCalledWith('Second');
  expect(host.querySelector('[aria-label="Editor"]')).toBe(input);
  expect(input.value).toBe('Draft');
  expect(input.selectionStart).toBe(2);
  expect(document.activeElement).toBe(input);
  expect(destroyed).not.toHaveBeenCalled();

  await form.node.at('answer').input('Third', false);
  await tick();
  const replacement = host.querySelector('[aria-label="Changed"]');
  expect(replacement).not.toBeNull();
  expect(replacement).not.toBe(input);
  expect(destroyed).toHaveBeenCalledTimes(1);
  owner.getRegion('fields').empty();
  expect(destroyed).toHaveBeenCalledTimes(2);
});

it('updates hosted View props when a live form group changes', async() => {
  const Show = View.extend({
    template: ({answer}) => `<output>${answer}</output>`,
    templateContext() {return {answer: this.getOption('bag').answer};},
  });
  const {host, form, show} = open({values: {g: {answer: 'First'}}});
  show(form.schema([
    {$formkit: 'group', name: 'g', children: [{$formkit: 'text', name: 'answer'}]},
    {$cmp: 'Show', props: {bag: '$values.g'}},
  ], {views: {Show}}));
  await tick();
  expect(host.querySelector('output').textContent).toBe('First');
  for (const answer of ['Second', 'Third']) {
    await form.node.at('g.answer').input(answer, false);
    await tick();
    expect(host.querySelector('output').textContent).toBe(answer);
  }
});

it.each([
  {description: 'the whole form', expression: '$values', path: 'person.name', read: bag => bag.person.name},
  {description: 'list rows', expression: '$values.rows', path: 'rows.0.name', read: bag => bag[0].name},
  {description: 'a computed aggregate', expression: '$select($values)', path: 'person.name', read: bag => bag.person.name},
])('updates hosted View props for nested edits in $description', async({expression, path, read}) => {
  const Show = View.extend({
    template: ({name}) => `<output>${name}</output>`,
    templateContext() {return {name: read(this.getOption('bag'))};},
  });
  const {host, form, show} = open({values: {person: {name: 'Alice'}, rows: [{name: 'Alice'}]}});
  show(form.schema([
    {$formkit: 'group', name: 'person', children: [{$formkit: 'text', name: 'name'}]},
    {$formkit: 'list', name: 'rows', sync: false, children: [
      {$formkit: 'group', index: 0, children: [{$formkit: 'text', name: 'name'}]},
    ]},
    {$cmp: 'Show', props: {bag: expression}},
  ], {views: {Show}, data: {select: values => values}}));
  await tick();
  expect(host.querySelector('output').textContent).toBe('Alice');
  for (const name of ['Beth', 'Charlie']) {
    await form.node.at(path).input(name, false);
    await tick();
    expect(form.node.at(path).value).toBe(name);
    expect(host.querySelector('output').textContent).toBe(name);
  }
});

it.each(['$values', '$select($values)'])('updates hosted View bound props after nested edits (%s)', async expression => {
  const Show = View.extend({
    template: ({name}) => `<output>${name}</output>`,
    templateContext() {return {name: this.getOption('person').details.name};},
  });
  const {host, form, show} = open({values: {person: {details: {name: 'Alice'}}}});
  show(form.schema([
    {$formkit: 'group', name: 'person', children: [
      {$formkit: 'group', name: 'details', children: [{$formkit: 'text', name: 'name'}]},
    ]},
    {$cmp: 'Show', bind: expression},
  ], {views: {Show}, data: {select: values => values}}));
  await tick();
  expect(host.querySelector('output').textContent).toBe('Alice');
  for (const name of ['Beth', 'Charlie']) {
    await form.node.at('person.details.name').input(name, false);
    await tick();
    expect(host.querySelector('output').textContent).toBe(name);
  }
});

it.each(['props', 'bind'])('keeps opaque model and collection props by identity (%s)', async mode => {
  class Model {
    constructor(label) {this.attributes = {label};}
  }
  class Collection {
    constructor(models) {this.models = models;}
  }
  const originalModel = new Model('First'), originalCollection = new Collection([originalModel]);
  const created = vi.fn(), destroyed = vi.fn();
  const Editor = View.extend({
    initialize({model, collection}) {created(model, collection);},
    template: () => '<input aria-label="Editor" value="Original">',
    onDestroy: destroyed,
  });
  const {host, form, show} = open({values: {answer: 'One'}});
  const dataFor = (model, collection) => mode === 'props' ? {model, collection} : {bag: {model, collection}};
  const bindings = mode === 'props' ? {props: {model: '$model', collection: '$collection'}} : {bind: '$bag'};
  const panel = show(form.schema([
    {$formkit: 'text', name: 'answer'},
    {$cmp: 'Editor', ...bindings},
  ], {views: {Editor}, data: dataFor(originalModel, originalCollection)}));
  await tick();
  expect(created).toHaveBeenCalledExactlyOnceWith(originalModel, originalCollection);
  expect(destroyed).not.toHaveBeenCalled();
  const input = host.querySelector('[aria-label="Editor"]');
  input.value = 'Draft';input.focus();input.setSelectionRange(2, 2);
  for (const answer of ['Two', 'Three']) {
    await form.node.at('answer').input(answer, false);
    await tick();
    expect(host.querySelector('[aria-label="Editor"]')).toBe(input);
    expect(input.value).toBe('Draft');
    expect(input.selectionStart).toBe(2);
    expect(document.activeElement).toBe(input);
  }
  expect(created).toHaveBeenCalledTimes(1);
  expect(destroyed).not.toHaveBeenCalled();

  // The View owns observation of opaque instances, but a replacement is a
  // new prop even when its enumerable contents are structurally identical.
  const replacementModel = new Model('First');
  panel.updateData(dataFor(replacementModel, originalCollection));
  expect(created.mock.lastCall[0]).toBe(replacementModel);
  expect(created.mock.lastCall[1]).toBe(originalCollection);
  expect(host.querySelector('[aria-label="Editor"]')).not.toBe(input);
  expect(destroyed).toHaveBeenCalledTimes(1);
  const replacementCollection = new Collection([originalModel]);
  panel.updateData(dataFor(replacementModel, replacementCollection));
  expect(created.mock.lastCall[0]).toBe(replacementModel);
  expect(created.mock.lastCall[1]).toBe(replacementCollection);
  expect(created).toHaveBeenCalledTimes(3);
  expect(destroyed).toHaveBeenCalledTimes(2);
});

it.each([
  {description: 'plain choices props', binding: {props: {choices: '$choices'}}, childSchema: false},
  {description: 'computed choices props', binding: {props: {choices: '$selectChoices($values.answer)'}}, childSchema: true},
  {description: 'bound choices', binding: {bind: '$bag'}, childSchema: true},
])('retains a hosted View mounting FormKit fields with stable $description', async({binding, childSchema}) => {
  const {host, form, show} = open({values: {answer: 'One', hosted: 'Child value'}});
  const choices = [{label: 'First', value: 1}];
  let builds = 0;
  const Editor = View.extend({
    template: ({label}) => `<output>${label}</output><input aria-label="Editor" value="Original"><div class="child"></div>`,
    templateContext() {return {label: this.getOption('choices')[0].label};},
    regions: {child: '.child'},
    onRender() {
      // Stop acquiring child nodes after a handful of rebuilds so a broken
      // renderer cannot starve the test runner with an endless commit loop.
      if (++builds >= 6) {return;}
      this.showChildView('child', childSchema ?
        form.schema({$formkit: 'text', name: 'hosted'}) :
        form.field({name: 'hosted'}));
    },
  });
  const selectChoices = () => choices.map(choice => ({...choice}));
  const panel = show(form.schema([
    {$formkit: 'text', name: 'answer'},
    {$cmp: 'Editor', ...binding},
  ], {views: {Editor}, data: {choices, bag: {choices}, selectChoices}}));
  await tick();
  expect(builds).toBe(1);
  expect(host.querySelector('output').textContent).toBe('First');
  const input = host.querySelector('[aria-label="Editor"]'), child = host.querySelector('[name="hosted"]');
  expect(child).not.toBeNull();
  input.value = 'Draft';input.focus();input.setSelectionRange(2, 2);
  for (const answer of ['Two', 'Three']) {
    await form.node.at('answer').input(answer, false);
    await tick();
    expect(host.querySelector('[aria-label="Editor"]')).toBe(input);
    expect(host.querySelector('[name="hosted"]')).toBe(child);
    expect(input.value).toBe('Draft');
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(2);
  }
  expect(builds).toBe(1);

  choices[0].label = 'Changed';
  panel.updateData({choices, bag: {choices}, selectChoices});
  await tick();
  expect(host.querySelector('output').textContent).toBe('Changed');
  expect(builds).toBe(2);
  expect(host.querySelector('[aria-label="Editor"]')).not.toBe(input);
});

it.each([
  {description: 'whole-form props', binding: {props: {bag: '$values'}}, read: view => view.getOption('bag')},
  {description: 'whole-form bind', binding: {bind: '$values'}, read: view => ({person: view.getOption('person')})},
])('settles hosted FormKit field acquisition with nested $description', async({binding, read}) => {
  const {host, form, show} = open({values: {person: {details: {name: 'Alice'}}, hosted: 'Child value'}});
  let builds = 0;
  const Editor = View.extend({
    template: ({name}) => `<output>${name}</output><div class="child"></div>`,
    templateContext() {return {name: read(this).person.details.name};},
    regions: {child: '.child'},
    onRender() {
      if (++builds >= 6) {return;}
      this.showChildView('child', form.field({name: 'hosted', value: 'Child value'}));
    },
  });
  show(form.schema([
    {$formkit: 'group', name: 'person', children: [
      {$formkit: 'group', name: 'details', children: [{$formkit: 'text', name: 'name'}]},
    ]},
    {$cmp: 'Editor', ...binding},
  ], {views: {Editor}}));
  await tick();
  expect(builds).toBe(1);
  expect(host.querySelector('output').textContent).toBe('Alice');
  expect(host.querySelector('[name="hosted"]')).not.toBeNull();
  await form.node.at('person.details.name').input('Beth', false);
  await tick();
  expect(host.querySelector('output').textContent).toBe('Beth');
  expect(host.querySelector('[name="hosted"]')).not.toBeNull();
  expect(form.node.at('hosted').value).toBe('Child value');
  expect(builds).toBe(2);
});

it('compares hosted data graphs by content without losing alias, array or opaque identity changes', () => {
  const source = new Date(0);
  const createBag = () => {
    const shared = {label: 'First'}, bag = {first: shared, second: shared, items: [1], source};
    bag.self = bag;
    return bag;
  };
  const created = vi.fn();
  const Show = View.extend({
    initialize({bag}) {created(bag);},
    template: ({summary}) => `<output>${summary}</output>`,
    templateContext() {
      const bag = this.getOption('bag');
      return {summary: [bag.first.label, bag.first === bag.second, bag.self === bag, bag.items.length].join('/')};
    },
  });
  const {host, form, show} = open();
  const panel = show(form.schema({$cmp: 'Show', props: {bag: '$bag'}}, {views: {Show}, data: {bag: createBag()}}));
  const output = () => host.querySelector('output');
  const original = output();
  expect(original.textContent).toBe('First/true/true/1');
  const bag = createBag();
  panel.updateData({bag});
  expect(output()).toBe(original);
  expect(created).toHaveBeenCalledTimes(1);

  bag.first.label = 'Changed';
  panel.updateData({bag});
  expect(output().textContent).toBe('Changed/true/true/1');
  bag.second = {...bag.first};
  panel.updateData({bag});
  expect(output().textContent).toBe('Changed/false/true/1');
  bag.items.length = 3;
  panel.updateData({bag});
  expect(output().textContent).toBe('Changed/false/true/3');
  bag.self = bag.first;
  panel.updateData({bag});
  expect(output().textContent).toBe('Changed/false/false/3');
  expect(created).toHaveBeenCalledTimes(5);

  const beforeReplacement = output();
  bag.source = new Date(0);
  panel.updateData({bag});
  expect(output()).not.toBe(beforeReplacement);
  expect(created).toHaveBeenCalledTimes(6);
});

it('retains hosted Views when only flat bound prop order changes', () => {
  const Editor = View.extend({template: () => '<input value="Original">'});
  const {host, form, show} = open();
  const panel = show(form.schema({$cmp: 'Editor', bind: '$bag'}, {
    views: {Editor}, data: {bag: {first: 'One', second: 'Two'}},
  }));
  const input = host.querySelector('input');input.value = 'Draft';input.focus();
  panel.updateData({bag: {second: 'Two', first: 'One'}});
  expect(host.querySelector('input')).toBe(input);
  expect(input.value).toBe('Draft');
  expect(document.activeElement).toBe(input);
  panel.updateData({bag: {second: 'Changed', first: 'One'}});
  expect(host.querySelector('input')).not.toBe(input);
});

it('retains hosted Views when bound prop names reorder, but respects nested ordering and changed prop names', () => {
  const Show = View.extend({
    template: () => '<input aria-label="Editor" value="Original"><output></output>',
    onRender() {this.el.querySelector('output').textContent = Object.keys(this.getOption('choices')).join(',');},
  });
  const {host, form, show} = open();
  const choices = {first: 'One', second: 'Two'};
  const panel = show(form.schema({$cmp: 'Show', bind: '$bag'}, {
    views: {Show}, data: {bag: {label: 'Editor', choices}},
  }));
  const input = host.querySelector('input');
  input.value = 'Draft';input.focus();input.setSelectionRange(2, 2);
  panel.updateData({bag: {choices, label: 'Editor'}});
  expect(host.querySelector('input')).toBe(input);
  expect(input.value).toBe('Draft');
  expect(input.selectionStart).toBe(2);
  expect(document.activeElement).toBe(input);
  panel.updateData({bag: {choices: {second: 'Two', first: 'One'}, label: 'Editor'}});
  const reordered = host.querySelector('input');
  expect(reordered).not.toBe(input);
  expect(host.querySelector('output').textContent).toBe('second,first');
  panel.updateData({bag: {choices, title: 'Editor'}});
  expect(host.querySelector('input')).not.toBe(reordered);
});

it.each([
  {nested: false, mode: 'props'},
  {nested: true, mode: 'props'},
  {nested: false, mode: 'bind'},
  {nested: true, mode: 'bind'},
])('refreshes the source of equal hosted data without replacing the View ($nested/$mode)', ({nested, mode}) => {
  const make = () => nested ? {group: {label: 'Current'}} : {label: 'Current'};
  const original = make(), latest = make();
  const Editor = View.extend({
    template: ({text}) => `<input value="Original"><output>${text}</output>`,
    templateContext() {
      const bag = this.getOption('bag');
      return {text: `${(nested ? bag.group : bag).label}/${this.getOption('other')}`};
    },
  });
  const {host, form, show} = open();
  const binding = mode === 'props' ? {props: {bag: '$bag', other: '$other'}} : {bind: '$bound', props: {other: '$other'}};
  const data = (bag, other) => ({bag, bound: {bag}, other});
  const panel = show(form.schema({$cmp: 'Editor', ...binding}, {views: {Editor}, data: data(original, 'One')}));
  const input = host.querySelector('input');
  input.value = 'Draft';input.focus();input.setSelectionRange(2, 2);
  panel.updateData(data(latest, 'One'));
  expect(host.querySelector('input')).toBe(input);
  expect(input.value).toBe('Draft');
  expect(input.selectionStart).toBe(2);
  expect(document.activeElement).toBe(input);
  (nested ? original.group : original).label = 'Old';
  panel.updateData(data(latest, 'Two'));
  expect(host.querySelector('output').textContent).toBe('Current/Two');
  expect(host.querySelector('input')).not.toBe(input);
});

it('updates aliases when equal data sources change across independent hosted props', () => {
  const Show = View.extend({
    template: ({same}) => `<output>${same}</output>`,
    templateContext() {return {same: this.getOption('left') === this.getOption('right')};},
  });
  const {host, form, show} = open();
  const make = () => ({nested: {value: 1}});
  const panel = show(form.schema({$cmp: 'Show', props: {left: '$left', right: '$right'}}, {
    views: {Show}, data: {left: make(), right: make()},
  }));
  expect(host.querySelector('output').textContent).toBe('false');
  const shared = make();
  panel.updateData({left: shared, right: shared});
  expect(host.querySelector('output').textContent).toBe('true');
});

it('retains real FormKit node props and opaque elements in plain arrays', async() => {
  class Item {}
  const item = new Item(), explicitlyOpaque = {__POJO__: false, data: {label: 'One'}};
  const created = vi.fn();
  const Editor = View.extend({
    initialize({formNode, items}) {created(formNode, items);},
    template: () => '<input aria-label="Editor" value="Original">',
  });
  const {host, form, show} = open({values: {answer: 'One'}});
  const data = {formNode: form.node, items: [item, explicitlyOpaque]};
  const panel = show(form.schema([
    {$formkit: 'text', name: 'answer'},
    {$cmp: 'Editor', props: {formNode: '$formNode', items: '$items'}},
  ], {views: {Editor}, data}));
  await tick();
  expect(created).toHaveBeenCalledTimes(1);
  const input = host.querySelector('[aria-label="Editor"]');
  explicitlyOpaque.data.label = 'Two';
  await form.node.at('answer').input('Two', false);
  await tick();
  panel.updateData({formNode: form.node, items: [item, explicitlyOpaque]});
  expect(host.querySelector('[aria-label="Editor"]')).toBe(input);
  expect(created).toHaveBeenCalledTimes(1);
  const replacement = new Item();
  panel.updateData({formNode: form.node, items: [replacement, explicitlyOpaque]});
  expect(created).toHaveBeenCalledTimes(2);
  expect(created.mock.lastCall[0]).toBe(form.node);
  expect(created.mock.lastCall[1][0]).toBe(replacement);
});

it('retains explicit component key identity when comparing hosted data', () => {
  const Show = View.extend({template: () => '<output>Editor</output>'});
  const {host, form, show} = open();
  const key = {id: 'same'}, select = value => value;
  const panel = show(form.schema({$cmp: 'Show', props: {key: '$select($key)'}}, {views: {Show}, data: {key, select}}));
  const output = host.querySelector('output');
  panel.updateData({key, select});
  expect(host.querySelector('output')).toBe(output);
  panel.updateData({key: {id: 'same'}, select});
  expect(host.querySelector('output')).not.toBe(output);
});

it('updates hosted View props when a schema data object is mutated in place', () => {
  const Show = View.extend({
    template: ({label}) => `<output>${label}</output>`,
    templateContext() {return {label: this.getOption('bag').label};},
  });
  const {host, form, show} = open();
  const bag = {label: 'First'};
  const panel = show(form.schema({$cmp: 'Show', props: {bag: '$bag'}}, {views: {Show}, data: {bag}}));
  expect(host.querySelector('output').textContent).toBe('First');
  bag.label = 'Second';
  panel.updateData({bag});
  expect(host.querySelector('output').textContent).toBe('Second');
  const output = host.querySelector('output');
  panel.updateData({bag});
  expect(host.querySelector('output')).toBe(output);
});

it('tears down after a failed hosted View replacement', () => {
  const {host, form, owner, show} = open();
  const Editor = View.extend({
    initialize({mode}) {if (mode === 'bad') {throw new Error('Rejected props');}},
    template: () => '<input aria-label="Editor">',
  });
  const panel = show(form.schema({$cmp: 'Editor', props: {mode: '$mode'}}, {views: {Editor}, data: {mode: 'good'}}));
  expect(host.querySelector('[aria-label="Editor"]')).not.toBeNull();
  expect(() => panel.updateData({mode: 'bad'})).toThrow('Rejected props');
  expect(host.querySelector('[aria-label="Editor"]')).toBeNull();
  expect(() => owner.getRegion('fields').empty()).not.toThrow();
  expect(host.querySelector('[aria-label="Editor"]')).toBeNull();
});

it('uses FormKit value cloning consistently at initialization and replacement', () => {
  const format = value => String(value), date = new Date('2026-01-01');
  const values = {record: {format, date, nested: {label: 'Original'}}};
  const {form} = open({values});
  values.record.nested.label = 'External mutation';
  expect(form.getValues().record).toEqual({format, date, nested: {label: 'Original'}});
  expect(form.getValues().record.date).toBe(date);
  form.setValues({record: {format, date, nested: {label: 'Replacement'}}});
  expect(form.getValues().record).toEqual({format, date, nested: {label: 'Replacement'}});
});

it('limits the error summary to validation and error messages', async() => {
  const {host, form, show} = open();
  show(form.schema([{$formkit: 'text', name: 'answer'}, {$cmp: 'FormKitSummary', props: {forceShow: true}}]));
  const node = form.node.at('answer');
  node.store.set(createMessage({key: 'notice', type: 'ui', value: 'Informational notice', meta: {showAsMessage: true}}));
  form.setErrors([], {answer: ['Server error']});await tick();
  const summary = host.querySelector('[aria-live="polite"]');
  expect(summary.textContent).toContain('Server error');expect(summary.textContent).not.toContain('Informational notice');
});

it('releases receipts from a failed Summary factory without destroying its borrowed live node', async() => {
  const onShow = vi.fn(), onSubmit = vi.fn();
  const {host, form, show} = open({onSubmit});show(form.field({name: 'answer'}));
  const node = form.node, field = node.at('answer'), helperHost = host.appendChild(document.createElement('aside'));
  const on = node.on, off = node.off, receipts = new Set();let registered = 0;
  // Track acquisitions through Core's public extension/event APIs.
  node.extend('on', {get: () => (...args) => {const receipt = on(...args);receipts.add(receipt);registered++;return receipt;}});
  node.extend('off', {get: () => receipt => {off(receipt);receipts.delete(receipt);}});
  try {
    expect(() => createSummary({host: helperHost, props: {node, onShow, sectionsSchema: {summary: {$cmp: 'Missing'}}}})).toThrow('Unknown component factory: Missing');
    form.setErrors([], {answer: ['Later borrowed-node error']});node.emit('submit-raw');await tick();
    expect(onShow).not.toHaveBeenCalled();expect(registered).toBeGreaterThan(0);expect(receipts.size).toBe(0);
    expect(helperHost.childNodes).toHaveLength(0);expect(node.at('answer')).toBe(field);
    await form.submit(new Event('submit', {cancelable: true}));await tick();
    expect(onSubmit).toHaveBeenCalledTimes(1);expect(onShow).not.toHaveBeenCalled();expect(receipts.size).toBe(0);
  } finally {
    for (const receipt of receipts) {off(receipt);}
    node.extend('on', {get: () => on});node.extend('off', {get: () => off});
  }
});

it('keeps delayed rejection in Messages until an invalid attempt and retains the summary latch across reset', async() => {
  const onShow = vi.fn(), onSubmit = vi.fn();
  const {host, form, show} = open({values: {answer: 'Ready'}, onSubmit});
  show(form.schema([
    {$formkit: 'text', name: 'answer', validation: 'required', validationVisibility: 'submit'},
    {$el: 'div', attrs: {'data-errors': true}, children: {$cmp: 'FormKitMessages'}},
    {$el: 'div', attrs: {'data-summary': true}, children: {$cmp: 'FormKitSummary', props: {onShow}}},
    {$el: 'div', attrs: {'data-forced': true}, children: {$cmp: 'FormKitSummary', props: {forceShow: true}}},
  ]));
  const summary = host.querySelector('[data-summary]'), messages = host.querySelector('[data-errors]'), forced = host.querySelector('[data-forced]');
  await form.submit(new Event('submit', {cancelable: true}));await tick();
  expect(onSubmit).toHaveBeenCalledTimes(1);
  await Promise.resolve();form.setErrors(['Save rejected'], {answer: ['Later server error']});await tick();
  expect(messages.textContent).toContain('Save rejected');expect(forced.textContent).toContain('Later server error');
  expect(summary.textContent).toBe('');expect(onShow).not.toHaveBeenCalled();
  form.setValues({answer: ''});await tick();
  await form.submit(new Event('submit', {cancelable: true}));await tick();
  expect(onSubmit).toHaveBeenCalledTimes(1);expect(summary.textContent).toContain('Answer is required.');expect(onShow).toHaveBeenCalledTimes(1);
  form.reset();await tick();
  expect(summary.textContent).toBe('');expect(messages.textContent).toBe('');expect(forced.textContent).toBe('');
  form.setErrors([], {answer: ['Updated server error']});await tick();
  expect(summary.textContent).toContain('Updated server error');
});

it('releases already mounted siblings when a late unknown component prevents schema ownership transfer', async() => {
  const disposed = vi.fn(), destroyed = vi.fn(), clicked = vi.fn();let button;
  const {form, show} = open({components: {Action({host}) {
    button = host.ownerDocument.createElement('button');button.addEventListener('click', clicked);host.append(button);
    return {destroy() {button.removeEventListener('click', clicked);button.remove();disposed();}};
  }}});
  const panel = form.schema([
    {$formkit: 'text', name: 'answer', onNode(node) {node.on('destroyed', destroyed);}},
    {$cmp: 'Action'},
    {$cmp: 'Missing'},
  ]);
  expect(() => show(panel)).toThrow('Unknown component factory: Missing');
  expect(button).toBeDefined();expect(panel.el.childNodes).toHaveLength(0);
  expect(form.node.at('answer')).toBeUndefined();expect(destroyed).toHaveBeenCalledTimes(1);expect(disposed).toHaveBeenCalledTimes(1);
  button.click();expect(clicked).not.toHaveBeenCalled();
  await tick();
  expect(form.node.at('answer')).toBeUndefined();expect(panel.el.childNodes).toHaveLength(0);
});

it.each(['direct', 'projected'])('releases an unreturned %s field after a late section-schema authoring error', async mode => {
  const destroyed = vi.fn();let earlier;
  const {form, show} = open();
  const spec = {name: 'answer', help: 'Help', onNode(node) {node.on('destroyed', destroyed);},
    sectionsSchema: {help: {$el: 'div', children: [{$el: 'span', attrs: {ref: element => {if (element) {earlier = element;}}}}, {$cmp: 'Missing'}]}},
  };
  const field = mode === 'direct' ? form.field(spec) : form.schema({$formkit: 'text', ...spec});
  expect(() => show(field)).toThrow('Unknown component factory: Missing');
  expect(earlier).toBeDefined();expect(field.el.childNodes).toHaveLength(0);
  expect(form.node.at('answer')).toBeUndefined();expect(destroyed).toHaveBeenCalledTimes(1);
  await tick();expect(form.node.at('answer')).toBeUndefined();
});

it.each(['constructor', 'toString', 'valueOf'])('does not resolve the inherited root token $%s', name => {
  const {host, form, show} = open();
  show(form.schema([
    {$el: 'output', attrs: {'data-plain': true}, children: `$${name}`},
    {$el: 'output', attrs: {'data-compiled': true}, children: `$: $${name} || ''`},
    {$formkit: 'text', name: 'answer', label: `$${name}`, children: {suffix: {$el: 'output', attrs: {'data-slot': true}, children: `$${name}`}}},
  ]));
  expect(host.querySelector('[data-plain]').textContent).toBe('');
  expect(host.querySelector('[data-compiled]').textContent).toBe('');
  expect(host.querySelector('[data-slot]').textContent).toBe('');
  expect(form.node.at('answer').props.label).toBeUndefined();
});

it('keeps errors added by a valid submit callback out of an unopened summary', async() => {
  const {host, form, show} = open({onSubmit() {form.setErrors([], {answer: ['Business rule error']});}});
  show(form.schema([{$formkit: 'text', name: 'answer'}, {$cmp: 'FormKitSummary'}]));
  await form.submit(new Event('submit', {cancelable: true}));await tick();
  expect(form.node.at('answer').context.messages).not.toEqual({});
  expect(host.querySelector('[aria-live="polite"]').textContent).toBe('');
});

it('keeps explicitly supplied token names and object prototype methods bound to their receivers', () => {
  class Record {
    constructor(label) {this.label = label;}
    describe() {return this.label.toUpperCase();}
  }
  const record = new Record('first');
  const {host, form, show} = open();
  const panel = show(form.schema({$el: 'output', children: [
    '$toString()', '/', '$record.describe()', '/', '$record.label.toUpperCase()', '/', '$record.label.toString()',
  ]}, {data: {toString: () => 'Explicit', record}}));
  expect(host.querySelector('output').textContent).toBe('Explicit/FIRST/FIRST/first');
  panel.updateData({toString: () => 'Changed', record: new Record('second')});
  expect(host.querySelector('output').textContent).toBe('Changed/SECOND/SECOND/second');
});

it('releases normally constructed slot fields and component resources with their Region', () => {
  const destroyed = vi.fn(), disposed = vi.fn();
  const {host, owner, form, show} = open({components: {Frame({renderSlot}) {
    const slot = renderSlot('default');
    return {destroy() {slot.destroy();disposed();}};
  }}});
  show(form.schema({$cmp: 'Frame', slots: {default: [
    {$formkit: 'text', name: 'answer', onNode(node) {node.on('destroyed', destroyed);}},
    {$cmp: 'FormKitMessages'},
  ]}}));
  expect(host.querySelector('input')).not.toBeNull();expect(form.node.at('answer')).toBeDefined();
  owner.getRegion('fields').empty();owner.getRegion('fields').empty();
  expect(host.querySelector('input')).toBeNull();expect(form.node.at('answer')).toBeUndefined();
  expect(destroyed).toHaveBeenCalledTimes(1);expect(disposed).toHaveBeenCalledTimes(1);
});

it.each(['constructor', 'toString', 'valueOf'])('rejects inherited %s as an undeclared component factory', name => {
  const {form, show} = open();
  expect(() => show(form.schema({$cmp: name}))).toThrow('Unknown component factory');
});

it('uses children for an if-only fragment and keeps its Core projection in step', () => {
  const {host, form, show} = open();
  const panel = show(form.schema({if: '$visible', children: [{$el: 'p', children: 'Shown'}, {$formkit: 'text', name: 'answer'}]}, {data: {visible: true}}));
  expect(host.querySelector('p')?.textContent).toBe('Shown');expect(form.node.at('answer')).toBeDefined();
  panel.updateData({visible: false});expect(host.querySelector('p')).toBeNull();expect(form.node.at('answer')).toBeUndefined();
  panel.updateData({visible: true});expect(host.querySelector('p')?.textContent).toBe('Shown');expect(form.node.at('answer')).toBeDefined();
});

it.each([
  {attrs: {innerHTML: '<b>Authored markup</b>'}},
  {attrs: {'__raw__innerHTML': '<b>Authored markup</b>'}},
  {bind: '$markup'},
])('rejects unsafe HTML assignment from authored field slots', attributes => {
  const {form, show} = open({data: {markup: {innerHTML: '<b>Authored markup</b>'}}});
  expect(() => show(form.field({name: 'answer', children: {help: {$el: 'aside', ...attributes}}}))).toThrow('Authored schema raw HTML unsupported');
});

it('leaves unconfigured icons empty with defaultConfig:false and honors an explicit loader', () => {
  const configured = defaultConfig();
  const {host, form, show} = open({...configured, defaultConfig: false, plugins: configured.plugins.filter(plugin => typeof plugin.iconHandler !== 'function')});
  const svg = '<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>';
  show(form.schema({$cmp: 'FormKitIcon', props: {icon: svg}}));
  expect(host.querySelector('svg')).toBeNull();
  show(form.schema({$cmp: 'FormKitIcon', props: {icon: svg, iconLoader: () => svg}}));
  expect(host.querySelector('svg path')).not.toBeNull();
});

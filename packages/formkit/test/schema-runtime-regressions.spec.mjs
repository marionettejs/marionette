import { afterEach, expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { createMessage } from '@formkit/core';
import { attachFormKit, defaultConfig } from '@mnjs/formkit';

const cleanup = [];
afterEach(() => {for (const close of cleanup.splice(0).reverse()) {close();}});
function open(options = {}) {
  const host = document.body.appendChild(document.createElement('main'));
  const root = new Region({el: host});
  const owner = new View({tagName: 'form', template: () => '<div class="fields"></div>', regions: {fields: '.fields'}});
  const form = attachFormKit(owner, options);root.show(owner);
  cleanup.push(() => {root.destroy();host.remove();});
  return {host, owner, form, show: child => owner.showChildView('fields', child)};
}
const tick = async() => {for (let i = 0; i < 20; i++) {await Promise.resolve();}};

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
  const {form, show} = open();
  expect(() => show(form.schema({$formkit: 'text', name: 'answer', children: {help: {$el: 'aside', ...attributes}}}, {data: {markup: {innerHTML: '<b>Authored markup</b>'}}}))).toThrow('Authored schema raw HTML unsupported');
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

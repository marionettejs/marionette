import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('associates labels with their own fields across fragments and forms', () => {
  const fields = [
    ['first', 'First field'],
    ['second', 'Second field'],
    ['details.nested', 'Nested field'],
    ['details.more.deep', 'Deep field'],
    ['direct', 'Direct field'],
    ['explicit', 'Explicit field'],
  ];
  const Form = View.extend({
    tagName: 'form',
    template: () => '<section class="first"></section><section class="second"></section><section class="details"></section><section class="direct"></section>',
    regions: { first: '.first', second: '.second', details: '.details', direct: '.direct' },
    initialize() { this.form = attachFormKit(this, {}); },
    onRender() {
      this.showChildView('first', this.form.schema([
        { $formkit: 'text', name: 'first', label: 'First field' },
        { $formkit: 'text', name: 'explicit', label: 'Explicit field', id: this.getOption('explicitId') },
      ]));
      this.showChildView('second', this.form.schema({ $formkit: 'text', name: 'second', label: 'Second field' }));
      this.showChildView('details', this.form.group('details').schema([
        { $formkit: 'text', name: 'nested', label: 'Nested field' },
        { $formkit: 'group', name: 'more', children: [
          { $formkit: 'text', name: 'deep', label: 'Deep field' },
        ] },
      ]));
      this.showChildView('direct', this.form.field({ name: 'direct', label: 'Direct field' }));
    },
  });
  const hostA = testHost();
  const hostB = testHost();
  const regionA = testResource(new Region({ el: hostA })), regionB = testResource(new Region({ el: hostB }));
  const a = testResource(new Form({ explicitId: 'billing-reference' }));
  const b = testResource(new Form({ explicitId: 'shipping-reference' }));
  regionA.show(a);
  regionB.show(b);
  const ids = [];
  for (const form of [a, b]) {
    for (const [path, text] of fields) {
      const name = path.split('.').at(-1);
      const input = form.el.querySelector(`input[name="${name}"]`);
      const label = [...form.el.querySelectorAll('label')].find((element) => element.textContent === text);
      expect(input.id).not.toBe('');
      expect(input.id).toBe(form.form.node.at(path).props.id);
      if (path === 'explicit') { expect(input.id).toBe(form.getOption('explicitId')); }
      expect(label).toBeDefined();
      expect(label.htmlFor).toBe(input.id);
      expect(label.control).toBe(input);
      ids.push(input.id);
    }
  }
  expect(new Set(ids).size).toBe(fields.length * 2);

  regionA.empty();
  expect(hostA.querySelector('input')).toBeNull();
  expect(hostB.querySelector('label').control).toBe(hostB.querySelector('input'));
});

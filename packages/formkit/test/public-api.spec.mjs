import { AttachedFormApplication } from './fixtures/attached-form-application.mjs';
import { destroyReceipts, openForm } from './fixtures/native-form-consumer.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Region, View, Application } from 'marionette';
import { attachFormKit, bindings, defaultConfig } from '@mnjs/formkit';
import { createFormKitHelpers } from '@mnjs/formkit/components';

const owners = [];
function host() { const element = document.createElement('main'); document.body.append(element); return element; }
function own(owner) { owners.push(owner); return owner; }
function show(target, settings = {}) {
  const { kit: form, owner, region } = openForm({ attachFormKit }, { Region, View }, { host: target, ...settings });
  own(region);
  return { form, owner, region };
}
afterEach(() => {
  for (const owner of owners.splice(0).reverse()) {owner.destroy();}
  document.body.replaceChildren();
});

describe('public forms and Marionette ownership', () => {
  it('attaches an empty form before any field child is shown', () => {
    const target = host();
    const { form, owner } = show(target);
    expect(form.getValues()).toEqual({});
    expect(form.node.children).toHaveLength(0);
    expect(target.querySelectorAll('input')).toHaveLength(0);
    owner.showChildView('fields', form.field({ name: 'first', label: 'First' }));
    expect(form.node.at('first')).toBeDefined();
    expect(target.querySelectorAll('input')).toHaveLength(1);
  });

  it('attaches typed-value forms and follows actual DOM input, errors, reset and destruction', async() => {
    const target = host();
    const { form, owner, region } = show(target, { values: { email: '' } });
    owner.showChildView('fields', form.field({
      name: 'email', type: 'email', label: 'Email', validation: 'required|email', validationVisibility: 'live',
    }));
    expect(owner).toBeInstanceOf(View);
    const node = form.node.at('email');
    expect(node).toBeDefined();
    const destroyed = destroyReceipts();
    destroyed.watch(form.node);
    destroyed.watch(node);
    const control = target.querySelector('input');
    control.value = 'paul@example.test'; control.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(form.getValues()).toEqual({ email: 'paul@example.test' }));
    expect(form.getFormState().valid).toBe(true);
    form.setErrors([], { email: ['Already registered'] });
    await vi.waitFor(() => expect(target.textContent).toContain('Already registered'));
    form.setErrors();
    form.setValues({ email: 'next@example.test' });
    expect(form.getValues().email).toBe('next@example.test');
    expect(target.querySelector('input')).toBe(control);
    form.reset();
    expect(form.getValues()).toEqual({ email: '' });
    region.destroy();
    expect(target.children).toHaveLength(0);
    destroyed.assertComplete(2);
  });

  it('works as an ordinary Region-owned View and retains named Core fields', async() => {
    const { form, owner: view, region } = show(host(), {
      values: { title: 'First' },
      template: '<div data-title></div><div data-extra></div>',
      regions: { title: '[data-title]', extra: '[data-extra]' },
    });
    const child = view.showChildView('title', form.field({ name: 'title', label: 'Title' }));
    const field = form.node.at('title'), element = view.el.querySelector('input');
    child.updateField({ label: 'Renamed' });
    view.showChildView('extra', form.field({ name: 'extra', type: 'checkbox' }));
    await vi.waitFor(() => expect(view.el.textContent).toContain('Renamed'));
    expect(form.node.at('title')).toBe(field);
    expect(view.el.querySelector('input')).toBe(element);
    expect(form.getValues().title).toBe('First');
    region.empty();
    expect(view.isDestroyed()).toBe(true);
    expect(region.el.children).toHaveLength(0);
  });

  it('runs schema component factories with live props and exactly one owner cleanup', async() => {
    let created = 0, destroyed = 0;
    const target = host();
    const { form, owner, region } = show(target, { components: {
      Badge({ host: container, props }) {
        created++; const badge = document.createElement('b'); container.append(badge); badge.textContent = props.text;
        return { update(next) { badge.textContent = next.text; }, destroy() { destroyed++; badge.remove(); } };
      }
    } });
    const fragment = owner.showChildView('fields', form.schema([
      { $el: 'h2', children: '$heading' },
      { $formkit: 'text', name: 'title', label: 'Title' },
      { $cmp: 'Badge', props: { text: '$heading' } },
    ], { data: { heading: 'Before' } }));
    fragment.updateData({ heading: 'After' });
    expect(target.querySelector('h2').textContent).toBe('After');
    expect(target.querySelector('b').textContent).toBe('After');
    expect(created).toBe(1);
    region.destroy(); expect(destroyed).toBe(1);
  });

  it('composes direct fields and schema under one form with independently updated sources', async() => {
    const target = host();
    const { form, owner, region } = show(target, {
      template: '<div data-direct></div><div data-schema></div><div data-extra></div>',
      regions: { direct: '[data-direct]', schema: '[data-schema]', extra: '[data-extra]' },
      values: { direct: 'Direct value', schemaField: 'Schema value' },
      formProps: { id: 'mixed-package-form' },
    });
    const fieldView = owner.showChildView('direct', form.field({ name: 'direct', label: 'Direct' }));
    const fragment = owner.showChildView('schema', form.schema(
      [{ $formkit: 'text', name: 'schemaField', label: '$label' }], { data: { label: 'Schema field' } },
    ));
    const direct = form.node.at('direct'), schemaField = form.node.at('schemaField');
    expect(form.node.props.id).toBe('mixed-package-form');
    expect(target.querySelectorAll('form')).toHaveLength(1);
    expect(target.querySelectorAll('input')).toHaveLength(2);
    expect(form.getValues()).toEqual({ direct: 'Direct value', schemaField: 'Schema value' });
    fieldView.updateField({ label: 'Updated direct' });
    owner.showChildView('extra', form.field({ name: 'added' }));
    expect(target.querySelectorAll('input')).toHaveLength(3);
    expect(form.node.at('schemaField')).toBe(schemaField);
    fragment.updateData({ label: 'Updated schema' });
    await vi.waitFor(() => expect(target.textContent).toContain('Updated schema'));
    expect(target.textContent).toContain('Updated direct');
    expect(form.node.at('direct')).toBe(direct);
    const destroyed = destroyReceipts();
    destroyed.watch(form.node);
    form.node.walk(node => destroyed.watch(node));
    region.destroy();
    destroyed.assertComplete(4);
  });

  it('prepares configuration before showing an Application-owned form View', async() => {
    const target = host();
    const app = own(new AttachedFormApplication({ region: { el: target }, config: { config: { locale: 'en' } }, form: {
      fields: [{ name: 'name', label: 'Name' }], values: { name: 'Ready' }
    } }));
    expect(app).toBeInstanceOf(Application); expect(app.getView()).toBeUndefined();
    await expect(app.start()).resolves.toBe(true);
    expect(app.getView()).toBeInstanceOf(View);
    expect(app.getView().form.getValues()).toEqual({ name: 'Ready' });
    expect(app.scope.rootConfig).toBeDefined();
    app.stop(); expect(target.children).toHaveLength(0);
  });

  it('exports an actual raw binding plugin and portable helper factory library', () => {
    expect(typeof bindings).toBe('function');
    expect(defaultConfig().plugins).toContain(bindings);
    expect(Object.keys(createFormKitHelpers()).sort()).toEqual(['FormKitIcon', 'FormKitMessages', 'FormKitSummary']);
  });
});

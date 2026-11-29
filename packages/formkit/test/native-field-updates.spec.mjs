import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { getReactiveStore } from '../src/runtime/upstream-bindings.mjs';

function setup(settings) {
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });
  const owner = new View({
    tagName: 'form',
    template: () => '<div class="field"></div>',
    regions: { field: '.field' },
  });
  const form = attachFormKit(owner, settings);
  region.show(owner);
  return { owner, form, destroy() { region.destroy(); host.remove(); } };
}

it('patches a Marionette child in place without resetting a draft or untouched declarations', async() => {
  const { owner, form, destroy } = setup();
  try {
    const onInput = vi.fn();
    const child = owner.showChildView('field', form.field({
      name: 'notes',
      label: 'Notes',
      help: 'Keep the original help',
      config: { delay: 30 },
      preserve: true,
      attrs: { placeholder: 'Write a note' },
      onInput,
    }));
    const node = form.node.at('notes');
    const input = child.el.querySelector('input');
    input.focus();
    input.value = 'unfinished draft';
    input.setSelectionRange(3, 6);
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(child.updateField({ label: 'Updated notes' })).toBe(child);
    await Promise.resolve();
    expect(child.el.querySelector('label').textContent).toBe('Updated notes');
    expect(child.el.textContent).toContain('Keep the original help');
    expect(input.placeholder).toBe('Write a note');
    expect(child.el.querySelector('input')).toBe(input);
    expect(form.node.at('notes')).toBe(node);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([3, 6]);
    expect(node.config.delay).toBe(30);

    await form.whenPendingEditsSettled();
    expect(onInput).toHaveBeenLastCalledWith('unfinished draft', node);
    expect(form.getValues()).toEqual({ notes: 'unfinished draft' });
    owner.getRegion('field').empty();
    expect(form.getValues()).toEqual({ notes: 'unfinished draft' });
  } finally { destroy(); }
});

it('does not replay stale declarations over a plugin on mount or on an unrelated patch', async() => {
  const { owner, form, destroy } = setup();
  try {
    const child = owner.showChildView('field', form.field({
      name: 'notes',
      help: 'Original declaration',
      config: { delay: 30 },
      attrs: { title: 'Original attribute', 'data-remove': 'declaration' },
      classes: { label: 'original-class' },
      plugins: [node => {
        node.on('created', () => {
          node.props.label = 'Plugin label';
          node.props.help = 'Plugin help';
          node.props.disabled = true;
          node.props._labelClass = 'plugin-class';
          node.config.delay = 51;
          node.props.attrs = { ...node.props.attrs, title: 'Plugin title', 'data-plugin': 'kept' };
        });
      }],
    }));
    const node = form.node.at('notes');
    const input = child.el.querySelector('input');
    const label = child.el.querySelector('label');
    expect(label.textContent).toBe('Plugin label');
    expect(child.el.textContent).toContain('Plugin help');
    expect(input.disabled).toBe(true);

    child.updateField({ disabled: false });
    await Promise.resolve();
    expect(input.disabled).toBe(false);
    expect(child.el.textContent).toContain('Plugin help');
    expect(node.config.delay).toBe(51);
    expect(input.title).toBe('Plugin title');
    expect(input.dataset.plugin).toBe('kept');
    expect(input.dataset.remove).toBe('declaration');
    expect(label.classList.contains('plugin-class')).toBe(true);

    child.updateField({ attrs: { placeholder: 'New note' }, classes: {}, config: { locale: 'en' } });
    await Promise.resolve();
    expect(input.title).toBe('Plugin title');
    expect(input.dataset.plugin).toBe('kept');
    expect(input.dataset.remove).toBeUndefined();
    expect(input.placeholder).toBe('New note');
    expect(label.classList.contains('plugin-class')).toBe(true);
    expect(node.config.delay).toBe(51);
    child.updateField({ help: 'Author-requested help', config: { delay: 17 } });
    await Promise.resolve();
    expect(child.el.textContent).toContain('Author-requested help');
    expect(node.config.delay).toBe(17);
  } finally { destroy(); }
});

it('keeps existing explicit clear operations local to declaration-owned options', async() => {
  const { owner, form, destroy } = setup({ config: { validationVisibility: 'live' } });
  try {
    const child = owner.showChildView('field', form.field({
      name: 'notes',
      label: 'Notes',
      validationVisibility: 'blur',
      errors: ['A declaration error'],
      attrs: { title: 'Notes title' },
      classes: { label: 'notes-label' },
    }));
    const node = form.node.at('notes');
    const input = child.el.querySelector('input');
    node.setErrors(['A separate server error']);
    expect(Object.values(node.store).map(message => message.value)).toContain('A declaration error');
    expect(input.title).toBe('Notes title');
    expect(child.el.querySelector('label').classList.contains('notes-label')).toBe(true);

    child.updateField({ errors: [], attrs: {}, classes: {}, validationVisibility: undefined });
    await Promise.resolve();
    expect(Object.values(node.store).map(message => message.value)).not.toContain('A declaration error');
    expect(Object.values(node.store).map(message => message.value)).toContain('A separate server error');
    expect(input.hasAttribute('title')).toBe(false);
    expect(child.el.querySelector('label').classList.contains('notes-label')).toBe(false);
    expect(node.props.validationVisibility).toBe('live');
    expect(form.node.at('notes')).toBe(node);
  } finally { destroy(); }
});

it('stages patches before render without changing the child identity or construction options', () => {
  const { owner, form, destroy } = setup();
  try {
    const onNode = vi.fn();
    const child = form.field({ name: 'notes', key: 'stable', defaultValue: 'initial', onNode, attrs: { id: 'stable-id' } });
    child.updateField({ type: 'text', help: 'Staged help' });
    for (const patch of [
      { name: 'other' }, { type: 'textarea' }, { key: 'next' }, { ignore: true },
      { attrs: { id: 'replacement-id' } }, { attrs: { id: 'stable-id', ignore: true } },
      { defaultValue: 'different' }, { onNode: () => {} }, { plugins: [() => {}] }, { index: 1 }, { sync: true },
    ]) {
      expect(() => child.updateField(patch)).toThrow(TypeError);
    }
    expect(onNode).not.toHaveBeenCalled();
    owner.showChildView('field', child);
    expect(onNode).toHaveBeenCalledExactlyOnceWith(form.node.at('notes'));
    expect(child.el.querySelector('input').id).toBe('stable-id');
    expect(child.el.textContent).toContain('Staged help');
    expect(form.getValues()).toEqual({ notes: 'initial' });
  } finally { destroy(); }
});

it('preserves the checkbox values and attributes that a plugin owns', async() => {
  const { owner, form, destroy } = setup();
  try {
    const child = owner.showChildView('field', form.field({
      name: 'choice',
      type: 'checkbox',
      defaultValue: 'declined',
      label: 'Choice',
      plugins: [node => {
        node.on('created', () => {
          node.props.onValue = 'accepted';
          node.props.offValue = 'declined';
        });
        node.on('prop:onValue', ({ payload }) => {
          node.props.attrs = { ...node.props.attrs, 'data-accepted': payload };
        });
      }],
    }));
    const input = child.el.querySelector('input');
    child.updateField({ label: 'Confirm choice' });
    input.click();
    await form.whenPendingEditsSettled();
    expect(form.getValues()).toEqual({ choice: 'accepted' });
    expect(child.el.querySelector('input')).toBe(input);

    child.updateField({ onValue: 'yes', attrs: { title: 'Confirmation' } });
    await Promise.resolve();
    expect(input.dataset.accepted).toBe('yes');
    expect(input.title).toBe('Confirmation');
    input.click();
    await form.whenPendingEditsSettled();
    expect(form.getValues()).toEqual({ choice: 'yes' });
  } finally { destroy(); }
});

it('invalidates root classes once without replacing a focused input or its validation', async() => {
  const rootClasses = suffix => section => ({ [section + '-' + suffix]: true });
  const { owner, form, destroy } = setup({ config: { rootClasses: rootClasses('before') } });
  try {
    const child = owner.showChildView('field', form.field({
      name: 'answer', label: 'Answer', help: 'Help for answer',
      validation: 'required', validationVisibility: 'live',
    }));
    const input = child.el.querySelector('input');
    const node = form.node.at('answer');
    await vi.waitFor(() => expect(child.el.textContent).toContain('Answer is required'));
    input.focus();
    expect(input.classList.contains('input-before')).toBe(true);

    const describedBy = input.getAttribute('aria-describedby');
    const validationMessage = describedBy.split(' ').map(id => document.getElementById(id))
      .find(element => element?.textContent === 'Answer is required.');
    expect(validationMessage).toBeDefined();

    // This Core prop event invalidates the class cache without also flushing validation state.
    const store = getReactiveStore(node.context), before = store.version;
    node.props.rootClasses = rootClasses('plugin');
    expect(store.version - before).toBe(1);

    node.config.rootClasses = rootClasses('after');
    node.config.classes = { input: { configured: true } };
    await vi.waitFor(() => {
      expect(input.classList.contains('input-after')).toBe(true);
      expect(input.classList.contains('configured')).toBe(true);
    });
    expect(input.classList.contains('input-before')).toBe(false);
    expect(child.el.querySelector('input')).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-describedby')).toBe(describedBy);
    expect(document.getElementById(validationMessage.id)).toBe(validationMessage);
    expect(form.getFormState().valid).toBe(false);
  } finally { destroy(); }
});

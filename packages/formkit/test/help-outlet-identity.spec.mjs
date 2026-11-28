import { expect, it, vi } from 'vitest';
import { mount } from '@mnjs/formkit';

it.each([
  ['shown', 'Help at mount'],
  ['initially absent', undefined],
])('keeps the stock input focused while its %s help fallback tag changes', async(_case, help) => {
  const host = document.body.appendChild(document.createElement('main'));
  const stock = {type: 'text',name: 'title',label: 'Title',help};
  const form = mount({host, fields: [stock], values: {title: 'initial'}});
  const locate = () => host.querySelector('input[name="title"]');

  try {
    const input = locate(), node = form.node.at('title'), blur = vi.fn();
    input.addEventListener('blur', blur);
    input.focus();
    input.value = 'draft text';
    input.setSelectionRange(2,6);
    input.dispatchEvent(new Event('input',{bubbles: true}));

    const paragraphs = {...stock, help: 'Updated help', sectionsSchema: {help: {$el: 'p'}}};
    form.setFields([paragraphs]);
    expect(host.querySelector('p')?.textContent).toBe('Updated help');
    expect(input.getAttribute('aria-describedby')).toBe(host.querySelector('p').id);

    form.setFields([stock]);
    expect(host.querySelector('p')).toBeNull();
    expect(host.querySelector('.formkit-help')?.textContent).toBe(help);
    expect(locate()).toBe(input);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart,input.selectionEnd]).toEqual([2,6]);
    expect(form.node.at('title')).toBe(node);
    expect(blur).not.toHaveBeenCalled();
    await form.whenPendingEditsSettled();
    expect(form.getValues()).toEqual({title: 'draft text'});
  } finally {
    form.destroy();
    expect(host.childNodes).toHaveLength(0);
    host.remove();
  }
});

it('does not remount a live authored help slot while the stock fallback tag changes', () => {
  const host = document.body.appendChild(document.createElement('main'));
  const stock = {type: 'text',name: 'title',help: 'Fallback'};
  const children = {help: {$el: 'strong',children: 'Actual slot'}};
  const form = mount({host,fields: [{...stock,children}]});

  try {
    const original = host.querySelector('strong');
    expect(original?.textContent).toBe('Actual slot');
    const paragraphs = {...stock,sectionsSchema: {help: {$el: 'p'}}};
    form.setFields([{...paragraphs,children}]);
    expect(host.querySelector('strong')).toBe(original);
    expect(host.querySelector('p')).toBeNull();
    form.setFields([paragraphs]);
    expect(host.querySelector('strong')).toBeNull();
    expect(host.querySelector('p')?.textContent).toBe('Fallback');
  } finally {
    form.destroy();
    expect(host.childNodes).toHaveLength(0);
    host.remove();
  }
});

it('retains a select, its option nodes and selected value across a help fallback change', () => {
  const host = document.body.appendChild(document.createElement('main'));
  const stock = {type: 'select',name: 'fruit',help: 'Pick a fruit',options: ['Apple','Pear']};
  const form = mount({host,fields: [stock],values: {fruit: 'Pear'}});

  try {
    const input = host.querySelector('select'), options = Array.from(input.options);
    input.focus();
    form.setFields([{...stock,sectionsSchema: {help: {$el: 'small'}}}]);
    expect(host.querySelector('small')?.textContent).toBe('Pick a fruit');
    expect(host.querySelector('select')).toBe(input);
    expect(Array.from(input.options)).toEqual(options);
    expect(input.selectedOptions[0]).toBe(options[1]);
    expect(document.activeElement).toBe(input);
  } finally {
    form.destroy();
    expect(host.childNodes).toHaveLength(0);
    host.remove();
  }
});

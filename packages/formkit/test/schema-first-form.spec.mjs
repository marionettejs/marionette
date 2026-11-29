import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit, FormKitView } from '@mnjs/formkit';

const phoneSelected = '$values.channel == "phone"';
const contactSchema = [
  {
    $formkit: 'select', name: 'channel', label: 'Preferred contact',
    options: { email: 'Email', phone: 'Phone' },
  },
  {
    $formkit: 'group', name: 'contact', children: [
      { $formkit: 'text', name: 'name', label: 'Name', validation: 'required', config: { delay: 30 } },
      { $formkit: 'text', name: 'phone', label: 'Phone number', validation: 'required', if: phoneSelected },
    ],
  },
];

const ContactForm = View.extend({
  tagName: 'form',
  template: () => '<section class="questions"></section><button type="submit">Save</button>',
  regions: { questions: '.questions' },
  events: { submit: 'save' },
  initialize({ settings }) {
    this.form = attachFormKit(this, settings);
  },
  onRender() {
    const fragment = this.form.schema(this.getOption('schema'), { views: this.getOption('views') });
    this.showChildView('questions', fragment);
  },
  save(event) {
    return this.form.submit(event);
  },
});

function edit(control, value) {
  control.value = value;
  control.dispatchEvent(new Event('input', { bubbles: true }));
}

it.each(['legacy', 'native'])('runs a complete schema-first %s form through validation, submit and Region teardown', async(mode) => {
  const host = document.body.appendChild(document.createElement('main'));
  const root = new Region({ el: host });
  const submitted = vi.fn(), invalid = vi.fn();
  const mountedNotes = [], destroyedNotes = [];
  const PhoneNote = View.extend({
    className: 'phone-note',
    template: ({ text }) => text,
    templateContext() {return { text: this.getOption('text') };},
    onAttach() {mountedNotes.push(this);},
    onDestroy() {destroyedNotes.push(this);},
  });
  const schema = mode === 'native' ? [
    ...contactSchema,
    { if: phoneSelected, then: { $cmp: 'PhoneNote', props: { text: 'We will call this number.' } } },
    { $cmp: 'FormKitMessages' },
  ] : contactSchema;
  const settings = { values: { channel: 'email' }, onSubmit: submitted, onSubmitInvalid: invalid };
  const view = mode === 'native' ? new ContactForm({ settings, schema, views: { PhoneNote } }) :
    new FormKitView({ ...settings, schema, formProps: { submitLabel: 'Save' } });
  const form = mode === 'native' ? view.form : view;

  try {
    root.show(view);
    expect(host.querySelectorAll('form')).toHaveLength(1);
    const control = name => host.querySelector(`[name="${name}"]`);
    const submit = () => {
      const event = new Event('submit', { bubbles: true, cancelable: true });
      view.el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    };
    const name = control('name'), channel = control('channel');

    submit();
    await vi.waitFor(() => expect(invalid).toHaveBeenCalledTimes(1));
    expect(submitted).not.toHaveBeenCalled();
    expect(form.getFormState().valid).toBe(false);
    expect(view.el.textContent).toContain('Sorry, not all fields are filled out correctly.');
    const errorId = name.getAttribute('aria-describedby');
    expect(document.getElementById(errorId)?.textContent).toBe('Name is required.');

    edit(channel, 'phone');
    await form.whenPendingEditsSettled();
    expect(form.getValues().channel).toBe('phone');
    const phone = control('phone');
    expect(phone).toBeTruthy();
    const phoneNode = form.node.at('contact.phone');
    const phoneDestroyed = vi.fn();
    phoneNode.on('destroyed', phoneDestroyed);
    if (mode === 'native') {
      expect(host.querySelector('.phone-note')?.textContent).toBe('We will call this number.');
      expect(mountedNotes).toHaveLength(1);
      expect(mountedNotes[0]).toBeInstanceOf(PhoneNote);
    }

    edit(name, 'Alex');
    edit(phone, '555-0100');
    expect(form.node.at('contact.name').value).not.toBe('Alex');
    submit(); // Save while the latest input still belongs to FormKit's edit queue.
    await vi.waitFor(() => expect(submitted).toHaveBeenCalledTimes(1));
    expect(submitted.mock.calls[0][0]).toEqual({ channel: 'phone', contact: { name: 'Alex', phone: '555-0100' } });
    expect(submitted.mock.calls[0][1]).toBe(form.node);
    expect(form.getFormState().valid).toBe(true);

    name.focus();
    edit(name, 'Alex Chen');
    name.setSelectionRange(2, 5);
    edit(channel, 'email');
    await form.whenPendingEditsSettled();
    expect(control('name')).toBe(name);
    expect(document.activeElement).toBe(name);
    expect([name.selectionStart, name.selectionEnd]).toEqual([2, 5]);
    expect(control('phone')).toBeNull();
    expect(form.node.at('contact.phone')).toBeUndefined();
    expect(phoneDestroyed).toHaveBeenCalledTimes(1);
    if (mode === 'native') {
      expect(host.querySelector('.phone-note')).toBeNull();
      expect(destroyedNotes).toEqual(mountedNotes);
    }
    submit();
    await vi.waitFor(() => expect(submitted).toHaveBeenCalledTimes(2));
    expect(submitted.mock.calls[1][0]).toEqual({ channel: 'email', contact: { name: 'Alex Chen' } });

    if (mode === 'native') {
      edit(channel, 'phone');
      await form.whenPendingEditsSettled();
      expect(mountedNotes).toHaveLength(2);
      expect(mountedNotes[1]).not.toBe(mountedNotes[0]);
    }
    const coreNodes = [form.node, form.node.at('contact'), form.node.at('contact.name'), form.node.at('channel')];
    if (mode === 'native') {coreNodes.push(form.node.at('contact.phone'));}
    const destroyed = coreNodes.map(node => {
      const stop = vi.fn();
      node.on('destroyed', stop);
      return stop;
    });
    root.empty();
    expect(view.isDestroyed()).toBe(true);
    expect(host.childNodes).toHaveLength(0);
    expect(form.node.children).toHaveLength(0);
    for (const stop of destroyed) {expect(stop).toHaveBeenCalledTimes(1);}
    expect(destroyedNotes).toEqual(mountedNotes);
  } finally {root.destroy();host.remove();}
});

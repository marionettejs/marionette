import { testResource, testHost } from './fixtures/test-resources.mjs';
import { expect, it, vi } from 'vitest';
import { Application, Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('reads live form and group values from a Marionette Region without mirroring data', async() => {
  const host = testHost();
  const submitted = vi.fn();
  const schema = [
    { $el: 'p', attrs: { class: 'channel' }, children: '$values.channel' },
    { $el: 'p', attrs: { class: 'status' }, children: '$value.status' },
    { $el: 'p', attrs: { class: 'hint' }, children: '$hint' },
    { $formkit: 'text', name: 'note', label: '$value.status', config: { delay: 0 } },
    { $formkit: 'text', name: 'reason', if: '$values.channel == "phone"', label: 'Call reason' },
    { $formkit: 'text', name: 'followup', if: '$value.status == "review"', label: 'Follow-up' },
    {
      $formkit: 'group', name: 'review', children: [
        { $el: 'p', attrs: { class: 'review-summary' }, children: '$value.summary' },
        { $formkit: 'text', name: 'summary', label: 'Summary', config: { delay: 0 } },
        { $formkit: 'text', name: 'address', if: '$values.channel == "mail"' },
      ],
    },
  ];
  const ignoredData = { values: { channel: 'not the root' }, value: { status: 'not the group' } };
  const Form = View.extend({
    tagName: 'form',
    template: () => '<div class="channel-field"></div><div class="status-field"></div><div class="questions"></div>',
    regions: { channel: '.channel-field', status: '.status-field', questions: '.questions' },
    events: { submit: 'save' },
    initialize() {
      this.form = attachFormKit(this, {
        values: { channel: 'phone', clinical: { status: 'triage', note: 'Initial note', review: { summary: 'Initial summary' } } },
        onSubmit: submitted,
      });
      this.clinical = this.form.group('clinical');
    },
    onRender() {
      this.showChildView('channel', this.form.field({ name: 'channel', config: { delay: 0 } }));
      this.showChildView('status', this.clinical.field({ name: 'status', config: { delay: 0 } }));
      this.showChildView('questions', this.clinical.schema(schema, { data: { hint: 'Original hint', ...ignoredData } }));
    },
    save(event) { this.pending = this.form.submit(event); },
  });
  const App = Application.extend({
    onStart() { this.showView(testResource(new Form())); },
  });
  const app = testResource(new App({ region: { el: host } }));
  try {
    await app.start();
    const formView = app.getView();
    const { form } = formView;
    const fragment = formView.getChildView('questions');
    const query = (selector) => fragment.el.querySelector(selector);
    const edit = async(input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await form.whenPendingEditsSettled();
    };
    const noteNode = form.node.at('clinical.note');
    const note = query('input[name="note"]');
    const noteLabel = note.labels[0];
    expect(query('.channel').textContent).toBe('phone');
    expect(query('.status').textContent).toBe('triage');
    expect(query('.hint').textContent).toBe('Original hint');
    expect(note.value).toBe('Initial note');
    expect(noteLabel.textContent).toBe('triage');
    expect(query('input[name="reason"]')).not.toBeNull();
    expect(query('input[name="followup"]')).toBeNull();
    expect(form.node.at('reason')).toBeUndefined();
    expect(query('.review-summary').textContent).toBe('Initial summary');
    await edit(query('input[name="summary"]'), 'Edited summary');
    expect(query('.review-summary').textContent).toBe('Edited summary');

    await edit(note, 'User draft');
    note.focus();
    note.setSelectionRange(1, 4);
    await edit(formView.getChildView('channel').el.querySelector('input'), 'mail');
    expect(query('.channel').textContent).toBe('mail');
    expect(query('.status').textContent).toBe('triage');
    expect(query('input[name="reason"]')).toBeNull();
    expect(form.node.at('clinical.reason')).toBeUndefined();
    expect(query('input[name="address"]')).not.toBeNull();

    await edit(formView.getChildView('status').el.querySelector('input'), 'review');
    expect(query('.channel').textContent).toBe('mail');
    expect(query('.status').textContent).toBe('review');
    expect(noteLabel.textContent).toBe('review');
    const followup = query('input[name="followup"]');
    expect(followup).not.toBeNull();
    const followupNode = form.node.at('clinical.followup');
    expect(followupNode).toBeDefined();
    await edit(followup, 'Call tomorrow');
    await edit(formView.getChildView('channel').el.querySelector('input'), 'phone');
    expect(query('.channel').textContent).toBe('phone');
    expect(query('input[name="address"]')).toBeNull();
    const reason = query('input[name="reason"]');
    expect(reason).not.toBeNull();
    await edit(reason, 'Original call');
    expect(query('input[name="followup"]')).toBe(followup);
    expect(form.node.at('clinical.followup')).toBe(followupNode);
    expect(query('input[name="note"]')).toBe(note);
    expect(form.node.at('clinical.note')).toBe(noteNode);
    expect(document.activeElement).toBe(note);
    expect([note.selectionStart, note.selectionEnd]).toEqual([1, 4]);

    fragment.updateData({ hint: 'New hint', ...ignoredData });
    expect(query('.hint').textContent).toBe('New hint');
    expect(query('.channel').textContent).toBe('phone');
    expect(query('.status').textContent).toBe('review');
    formView.el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await formView.pending;
    expect(submitted).toHaveBeenCalledExactlyOnceWith({
      channel: 'phone',
      clinical: {
        status: 'review', note: 'User draft', followup: 'Call tomorrow', reason: 'Original call',
        review: { summary: 'Edited summary' },
      },
    }, form.node);

    formView.getRegion('questions').empty();
    expect(form.node.at('clinical.note')).toBeUndefined();
    expect(form.node.at('clinical.followup')).toBeUndefined();
    await edit(formView.getChildView('channel').el.querySelector('input'), 'mail');
    expect(form.node.at('clinical.reason')).toBeUndefined();
  } finally { app.destroy(); host.remove(); }
});

it('leaves explicit data aliases in an ordinary FormKitSchema component alone', () => {
  const host = testHost();
  const region = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div class="layout"></div>', regions: { layout: '.layout' } }));
  const form = attachFormKit(owner);
  region.show(owner);
  owner.showChildView('layout', form.schema({
    $cmp: 'FormKitSchema',
    props: {
      '__raw__schema': [
        { $el: 'span', attrs: { class: 'schema-values' }, children: '$values' },
        { $el: 'span', attrs: { class: 'schema-value' }, children: '$value' },
      ],
      data: { values: 'Given values', value: 'Given value' },
    },
  }));
  try {
    expect(host.querySelector('.schema-values').textContent).toBe('Given values');
    expect(host.querySelector('.schema-value').textContent).toBe('Given value');
  } finally { region.destroy(); host.remove(); }
});

it('keeps the attached form values distinct from an ignored Core group', async() => {
  const host = testHost();
  const app = new Application({ region: { el: host } });
  const owner = testResource(new View({
    tagName: 'form',
    template: () => '<div class="root"></div><div class="extras"></div><div class="layout"></div>',
    regions: { root: '.root', extras: '.extras', layout: '.layout' },
  }));
  const form = attachFormKit(owner, { values: { channel: 'phone' } });
  const extras = form.group('extras', { ignore: true, defaultValue: { status: 'triage' } });
  try {
    app.showView(owner);
    const root = owner.showChildView('root', form.field({ name: 'channel', config: { delay: 0 } }));
    const detached = owner.showChildView('extras', extras.field({ name: 'status', config: { delay: 0 } }));
    const layout = owner.showChildView('layout', extras.schema([
      { $el: 'span', attrs: { class: 'actual-root' }, children: '$values.channel' },
      { $el: 'span', attrs: { class: 'ignored-group' }, children: '$value.status' },
    ]));
    expect(layout.el.querySelector('.actual-root').textContent).toBe('phone');
    expect(layout.el.querySelector('.ignored-group').textContent).toBe('triage');
    await extras.node.at('status').input('review', false);
    await Promise.resolve();
    expect(layout.el.querySelector('.ignored-group').textContent).toBe('review');
    expect(layout.el.querySelector('.actual-root').textContent).toBe('phone');
    expect(form.getValues()).toEqual({ channel: 'phone' });

    await form.node.at('channel').input('mail', false);
    await Promise.resolve();
    expect(layout.el.querySelector('.actual-root').textContent).toBe('mail');
    expect(layout.el.querySelector('.ignored-group').textContent).toBe('review');
    expect(owner.getChildView('root')).toBe(root);
    expect(owner.getChildView('extras')).toBe(detached);
  } finally { app.destroy(); host.remove(); }
});

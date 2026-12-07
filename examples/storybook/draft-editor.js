import { Radio, View } from 'marionette';

const channel = Radio.channel('storybook-draft-editor');

export const DraftEditor = View.extend({
  className: 'draft-editor',

  template: () => `
    <h2 data-title></h2>
    <label>Draft <textarea rows="3"></textarea></label>
    <button type="button" data-save>Save draft</button>
    <button type="button" data-notify>Broadcast refresh</button>
    <p>Refreshes received: <output aria-label="Refreshes received">0</output></p>
  `,

  ui: {
    title: '[data-title]',
    draft: 'textarea',
    save: '[data-save]',
    notify: '[data-notify]',
    refreshes: 'output',
  },

  events: {
    'click @ui.save': 'save',
    'click @ui.notify': 'notify',
  },

  initialize({ title, initialDraft }) {
    this.title = title;
    this.initialDraft = initialDraft;
  },

  onRender() {
    this.setTitle(this.title);
    this.getUI('draft')[0].value = this.initialDraft;
  },

  onAttach() {
    this.listenTo(channel, 'refresh', this.onRefresh);
  },

  onDetach() {
    this.stopListening(channel, 'refresh', this.onRefresh);
  },

  setTitle(title) {
    this.title = title;
    this.getUI('title')[0].textContent = title;
  },

  save() {
    this.trigger('save', this.getUI('draft')[0].value);
  },

  notify() {
    channel.trigger('refresh');
  },

  onRefresh() {
    const output = this.getUI('refreshes')[0];
    output.value = Number(output.value) + 1;
  },
});

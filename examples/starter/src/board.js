import { View } from 'marionette';
import { html } from '@mnjs/html';

const Win = View.extend({
  /**
   * @param {{ number: number, title: string }} win Recorded win.
   * @returns {import('@mnjs/html').HTMLTemplateResult} Numbered victory.
   */
  template: ({ number, title }) => html`<strong>Small victory #${number}</strong><p>${title}</p>`,
});

export const Board = View.extend({
  template: () => html`
    <header><span aria-hidden="true">✳</span> Small victories department</header>
    <h1>That <em>counts.</em></h1>
    <form>
      <label for="win">What went right today?</label>
      <input id="win" placeholder="Made the call" maxlength="120" required
        pattern=".*\\S.*" title="Include at least one non-space character." />
      <button type="submit">Count it</button>
    </form>
    <section role="status" aria-label="Latest victory"></section>
  `,
  regions: { latest: '[role=status]' },
  ui: { entry: '#win' },
  events: { 'submit form': 'record' },
  collectionEvents: { add: 'showLatest' },

  /** @param {SubmitEvent} event Form submission. */
  record(event) {
    event.preventDefault();
    const input = /** @type {HTMLInputElement} */ (this.getUI('entry')?.[0]);
    const wins = /** @type {import('@mnjs/data').Collection} */ (this.collection);

    wins.add({ number: wins.length + 1, title: input.value.trim() });
    input.value = '';
    input.focus();
  },

  /** @param {import('@mnjs/data').Model} model Added win. */
  showLatest(model) {
    this.showChildView('latest', new Win({ model }));
  },
});

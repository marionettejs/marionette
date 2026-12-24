import { View } from 'marionette';
import { html } from '@mnjs/html';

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
  createState() {
    return { count: 0 };
  },

  /** @param {SubmitEvent} event Form submission. */
  record(event) {
    event.preventDefault();
    const input = /** @type {HTMLInputElement} */ (this.getUI('entry')?.[0]);
    const title = input.value.trim();
    const number = ++this.getState().count;

    this.showChildView('latest', new View({
      template: () => html`<strong>Small victory #${number}</strong><p>${title}</p>`,
    }));
    input.value = '';
    input.focus();
  },
});

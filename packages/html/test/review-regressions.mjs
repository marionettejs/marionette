import {html, render, noChange} from '@mnjs/html';
import {keyed} from '@mnjs/html/directives/keyed.js';

export function registerReviewRegressions(test, assert) {
const fixture = () => document.createElement('div');

test('keyed preserves sibling interpolation values in an attribute', () => {
  const el = fixture();
  const view = (key, value, sibling) => html`<div title="${sibling} / ${keyed(key, value)}"></div>`;
  render(view(1, 'first', 'kept'), el);
  assert.equal(el.firstElementChild.title, 'kept / first');
  render(view(2, 'second', noChange), el);
  assert.equal(el.firstElementChild.title, 'kept / second');
});

test('keyed pending compound values reset only their slot to empty text', () => {
  const el = fixture();
  const view = (key, value, sibling) => html`<div title="${sibling} / ${keyed(key, value)}"></div>`;
  render(view(1, 'old', 'kept'), el);
  render(view(2, noChange, noChange), el);
  assert.equal(el.firstElementChild.title, 'kept / ');
});
}

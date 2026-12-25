import {html, render, noChange} from '@mnjs/html';
import {keyed} from '@mnjs/html/directives/keyed.js';

export function registerReviewRegressions(test, assert) {
const fixture = () => document.createElement('div');

test('mixed-case raw text closing tags preserve following bindings', () => {
  for (const view of [
    v => html`<STYLE>p {}</style><p title=${v}>${v}</p>`,
    v => html`<textarea>text</TEXTAREA><p title=${v}>${v}</p>`,
    v => html`<Title>label</title><p title=${v}>${v}</p>`,
    v => html`<SCRIPT type="application/json">{}</script><p title=${v}>${v}</p>`,
  ]) {
    const root = fixture();
    render(view('one'), root);
    const p = root.querySelector('p');
    assert.equal(p.title, 'one');
    render(view('two'), root);
    assert.equal(root.querySelector('p'), p);
    assert.equal(p.title, 'two');
    assert.equal(p.textContent, 'two');
  }
});

test('a longer end tag name remains title text', () => {
  const root = fixture();
  const view = v => html`<title>Example </TITLEBAR> ${v}</title>`;
  render(view('one'), root);
  render(view('two'), root);
  assert.equal(root.querySelector('title').textContent, 'Example </TITLEBAR> two');
});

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

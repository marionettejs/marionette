import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { render, html } = await import('@mnjs/html');
test('the synchronous API has no sanitizer policy hooks', () => {
  assert.equal(render.setSanitizer, undefined);
  assert.equal(render.createSanitizer, undefined);
  const el = document.createElement('div');
  render(html`<p>${'<img src=x onerror=alert(1)>'}</p>`, el);
  assert.equal(el.querySelector('img'), null);
  assert.equal(el.textContent, '<img src=x onerror=alert(1)>');
});

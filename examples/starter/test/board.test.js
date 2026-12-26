import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';

test('count wins in place and keep the input ready for the next one', async t => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const { window } = new JSDOM(page);
  t.after(() => {
    window.close();
    delete globalThis.window;
    delete globalThis.document;
  });
  globalThis.window = window;
  globalThis.document = window.document;
  assert.equal(document.querySelector('script[type="module"]').getAttribute('src'), '/src/main.js');
  await import('../src/main.js');

  const input = document.querySelector('input');
  assert.ok(input, document.querySelector('#app')?.textContent === '[object Object]' ?
    'Check setDomApi(HtmlDomApi) in src/main.js before mounting the board.' :
    'Expected the entry form to render an input.');
  const button = document.querySelector('button');
  const latest = document.querySelector('[role=status]');
  let submission;
  document.addEventListener('submit', event => { submission = event; });

  input.value = '  <first>  ';
  button.click();
  assert.equal(submission.defaultPrevented, true);
  assert.equal(latest.querySelector('p').textContent, '<first>');
  assert.equal(input.value, '');
  assert.equal(document.activeElement, input);

  input.value = '   ';
  button.click();
  assert.equal(input.validity.patternMismatch, true);
  assert.equal(latest.querySelector('p').textContent, '<first>');

  input.value = 'Second';
  button.click();
  assert.equal(latest.querySelector('strong').textContent, 'Small victory #2');
  assert.equal(latest.querySelector('p').textContent, 'Second');
  assert.equal(document.querySelector('input'), input);
});

import './setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {html, render, noChange} from '@mnjs/html';
import {Directive, directive} from '@mnjs/html/directive';

test('the package exposes only the synchronous HTML 2 entry points', async () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.deepEqual(Object.keys(manifest.exports).sort(), [
    '.', './directive', './directives/keyed.js', './directives/live.js',
    './directives/repeat.js', './directives/unsafe-html.js', './marionette', './package.json',
  ]);
  for (const name of ['keyed', 'live', 'repeat', 'unsafe-html']) {
    const values = await import(`@mnjs/html/directives/${name}.js`);
    assert.deepEqual(Object.keys(values), [name === 'unsafe-html' ? 'unsafeHTML' : name]);
  }
  for (const path of ['async-directive', 'directive.js', 'directive-helpers', 'static', 'directives/ref.js',
    'directives/until.js', 'directives/class-map.js', 'directives/cache.js']) {
    await assert.rejects(import(`@mnjs/html/${path}`), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
  assert.deepEqual(Object.keys(await import('@mnjs/html')).sort(), ['html', 'noChange', 'nothing', 'render', 'svg']);
  assert.deepEqual(Object.keys(await import('@mnjs/html/marionette')).sort(), ['HtmlDomApi', 'default', 'setContents']);
});

test('nested synchronous directives preserve independent per-slot state', () => {
  const root = document.createElement('div');
  let updates = 0;
  const memo = directive(class extends Directive {
    render(value) {
      if (this.last === value) return noChange;
      updates++;
      this.last = value;
      return value;
    }
  });
  const wrap = directive(class extends Directive { render(v) { return memo(v); } });
  const put = v => render(html`<p title="${wrap(v)}-${wrap('A')}">${wrap(v)}</p>`, root);
  put('one');
  put('one');
  put('two');
  assert.equal(updates, 5);
  assert.equal(root.firstElementChild.title, 'two-A');
  assert.equal(root.textContent, 'two');
});

test('a failed standalone insertion does not leave a stale template instance', () => {
  const root = document.createElement('div');
  const put = v => render(html`<p>${v}</p>`, root);
  put('first');
  assert.throws(() => render(document, root), {name: 'HierarchyRequestError'});
  put('second');
  assert.equal(root.textContent, 'second');
});

test('directive placement errors fail before connecting the template', async () => {
  const {repeat} = await import('@mnjs/html/directives/repeat.js');
  const {live} = await import('@mnjs/html/directives/live.js');
  const {unsafeHTML} = await import('@mnjs/html/directives/unsafe-html.js');
  const root = document.createElement('div');
  assert.throws(() => render(html`<p>${live('a')}</p>`, root), /live/);
  assert.throws(() => render(html`<p title="x${live('a')}"></p>`, root), /single expression/);
  assert.throws(() => render(html`<p title=${repeat([], x => x)}></p>`, root), /repeat/);
  assert.throws(() => render(html`<p title=${unsafeHTML('a')}></p>`, root), /unsafeHTML/);
  assert.equal(root.childElementCount, 0);
});

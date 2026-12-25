import './setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {html, render, noChange, nothing} from '@mnjs/html';
import {Directive, directive} from '@mnjs/html/directive';
import {keyed} from '@mnjs/html/directives/keyed.js';
import {repeat} from '@mnjs/html/directives/repeat.js';
import {HtmlDomApi} from '@mnjs/html/marionette';
import {createMarionette} from 'marionette';

for (const binding of ['attribute', 'compound', 'property']) {
  test(`a new key restarts a memoized ${binding} binding only in its own slot`, () => {
    const root = document.createElement('div');
    const memo = directive(class extends Directive {
      render(value) {
        if (this.last === value) return noChange;
        this.last = value;
        return value;
      }
    });
    const template = {
      attribute: v => html`<input title=${v}>`,
      compound: (v, left) => html`<input title="${left}:${v}">`,
      property: v => html`<input .value=${v}>`,
    }[binding];
    const field = binding === 'property' ? 'value' : 'title';
    const put = (k, left = noChange) => render(template(keyed(k, memo('saved')), left), root);
    put(1, 'first');
    const input = root.firstElementChild;
    input[field] = 'draft';
    put(1);
    assert.equal(input[field], 'draft');
    put(2);
    assert.equal(root.firstElementChild, input);
    assert.equal(input[field], binding === 'compound' ? 'first:saved' : 'saved');
  });
}

const rows = ids => repeat(ids, id => id, id => html`<li>${id === -1 ? document : id}</li>`);

for (const recovery of ['clear root', 'change list key', 'replace View']) {
  test(`recover from a failed row commit without disturbing a sibling: ${recovery}`, () => {
    const host = document.createElement('section');
    const editor = document.createElement('input');
    const root = document.createElement('div');
    host.append(editor, root);
    document.body.append(host);
    const mn = createMarionette();
    mn.setDomApi(HtmlDomApi);
    const region = new mn.Region({el: root});
    let generation = 0;
    let ids = [1, 2, 3];
    const template = () => html`<ul>${recovery === 'change list key'
      ? keyed(generation, rows(ids)) : rows(ids)}</ul>`;
    const fresh = () => region.show(new mn.View({template}));
    const put = () => recovery === 'replace View' ? region.currentView.render() : render(template(), root);
    try {
      if (recovery === 'replace View') fresh();
      else put();
      const list = root.querySelector('ul');
      editor.value = 'draft';
      editor.focus();
      editor.setSelectionRange(1, 3);
      ids = [2, -1, 3];
      assert.throws(put, {name: 'HierarchyRequestError'});
      ids = [2, 3];
      if (recovery === 'replace View') {
        fresh();
      } else {
        if (recovery === 'clear root') render(nothing, root);
        else generation++;
        put();
        if (recovery === 'change list key') assert.equal(root.querySelector('ul'), list);
      }
      assert.equal(root.textContent, '23');
      ids = [3, 4];
      put();
      assert.equal(root.textContent, '34');
      assert.equal(document.activeElement, editor);
      assert.equal(editor.value, 'draft');
      assert.deepEqual([editor.selectionStart, editor.selectionEnd], [1, 3]);
    } finally {
      region.destroy();
      host.remove();
    }
  });
}

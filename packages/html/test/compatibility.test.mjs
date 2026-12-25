import './setup.mjs';
import {test, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {html, svg, render, nothing, noChange} from '@mnjs/html';
import {directive, Directive} from '@mnjs/html/directive';
import {unsafeHTML} from '@mnjs/html/directives/unsafe-html.js';
import * as lit from 'lit-html';
import {directive as litDirective, Directive as LitDirective} from 'lit-html/directive.js';

const roots = [];
function fixture() {
  const el = document.createElement('div');
  document.body.append(el);
  roots.push(el);
  return el;
}
afterEach(() => {
  for (const el of roots.splice(0)) {
    render(nothing, el);
    el.remove();
  }
});

test('non-event on-prefix attributes and properties work normally', () => {
  const el = fixture();
  const data = {enabled: true};
  render(html`<div .one=${1} ?online=${true} .onboarding=${data} data-onward=${'yes'}></div>`, el);
  const child = el.firstElementChild;
  assert.equal(child.one, 1);
  assert.equal(child.hasAttribute('online'), true);
  assert.equal(child.onboarding, data);
  assert.equal(child.getAttribute('data-onward'), 'yes');
});

let foreignCalls = 0;
const development = process.execArgv.includes('--conditions=development');
class Foreign extends LitDirective {
  render() { foreignCalls++; return 'foreign'; }
}
const foreign = litDirective(Foreign);
const positions = {
  child: value => html`<div>${value}</div>`,
  attribute: value => html`<div title=${value}></div>`,
  compound: value => html`<div title="before ${value} after"></div>`,
  property: value => html`<div .payload=${value}></div>`,
  boolean: value => html`<div ?hidden=${value}></div>`,
};
for (const [name, template] of Object.entries(positions)) {
  test(`foreign directives are not executed as local ${name} directives`, () => {
    const el = fixture();
    class Local extends Directive {
      render() { return noChange; }
    }
    render(template(directive(Local)()), el);
    if (development) {
      assert.throws(() => render(template(foreign()), el), /MN_HTML_FOREIGN_VALUE/);
    } else {
      render(template(foreign()), el);
    }
    assert.equal(foreignCalls, 0);
    render(nothing, el);
  });
}
test('nested local directives cannot smuggle a foreign result', () => {
  const el = fixture();
  class PassThrough extends Directive {
    render(value) { return value; }
  }
  const pass = directive(PassThrough);
  for (const value of [foreign(), lit.html`<b>foreign</b>`]) {
    if (development) assert.throws(() => render(pass(value), el), /MN_HTML_FOREIGN_VALUE/);
    else {
      render(pass(value), el);
      assert.equal(el.querySelector('b'), null);
      assert.equal(foreignCalls, 0);
    }
  }
});

for (const [name, use, markup, tag, namespace] of [
  ['HTML', unsafeHTML, '<b>trusted</b>', 'b', 'http://www.w3.org/1999/xhtml'],
]) {
  test(`explicit unsafe${name} renders trusted markup and clears`, () => {
    const el = fixture();
    const template = value => html`${use(value)}`;
    render(template(markup), el);
    const node = el.querySelector(tag);
    assert.equal(node.namespaceURI, namespace);
    render(template(markup), el);
    assert.equal(el.querySelector(tag), node);
    render(template(noChange), el);
    assert.equal(el.querySelector(tag), node);
    render(template(nothing), el);
    assert.equal(el.querySelector(tag), null);
    assert.throws(() => render(template(123), el), /non-string/);
  });
}

test('production internals cannot overwrite ordinary custom directive fields', () => {
  const el = fixture();
  class Custom extends Directive {
    p = 'p';
    t = 't';
    $ = '$';
    render() { return this.p + this.t + this.$; }
  }
  render(directive(Custom)(), el);
  assert.equal(el.textContent, 'pt$');
});

for (const template of [
  svg`<animate onbegin=${'alert(1)'}></animate>`,
  svg`<animate onend=${'alert(1)'}></animate>`,
  svg`<animate onrepeat=${'alert(1)'}></animate>`,
]) {
  test('SVG animation event attributes reject even without IDL handler properties', () => {
    assert.throws(() => render(template, fixture()), /MN_HTML_EVENT_BINDING/);
  });
}

for (const template of [
  html`<input onfocusin=${'alert(1)'}>`,
  html`<input onfocusout=${'alert(1)'}>`,
  html`<div onbeforeload=${'alert(1)'}></div>`,
]) {
  test('inline handler attributes reject without an IDL property', () => {
    assert.throws(() => render(template, fixture()), /MN_HTML_EVENT_BINDING/);
  });
}

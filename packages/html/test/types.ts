import {html, render, svg, nothing, noChange, type HTMLTemplateResult, type RenderOptions} from '@mnjs/html';
import HtmlDomApi from '@mnjs/html/marionette';
import {directive, Directive, PartType, type DirectiveResult, type Part} from '@mnjs/html/directive';
import {repeat} from '@mnjs/html/directives/repeat.js';
import {keyed} from '@mnjs/html/directives/keyed.js';
import {live} from '@mnjs/html/directives/live.js';
import {unsafeHTML} from '@mnjs/html/directives/unsafe-html.js';

const label = directive(class extends Directive {
  override update(part: Part, [n]: [number]) {
    if (part.type === PartType.CHILD) {
      // @ts-expect-error Range observations are read-only.
      part.startNode = null;
    }
    return this.render(n);
  }
  render(n: number) { return n ? n.toFixed() : noChange; }
});
const t: HTMLTemplateResult = html`<input .value=${live('draft')}>${repeat([1], n => n,
  n => keyed(n, label(n)))}<svg>${svg`<circle/>`}</svg>`;
// @ts-expect-error A directive result is not an arbitrary object.
const _invalid: DirectiveResult = {};
const opts: RenderOptions = {renderBefore: document.body.firstChild};
const root = render(t, document.body, opts);
root.parentNode;
HtmlDomApi.setContents(document.body, unsafeHTML('<b>trusted</b>'));
HtmlDomApi.detachContents(document.body);
render(nothing, document.body);
// @ts-expect-error Directive arguments retain their declared types.
label('1');
// @ts-expect-error The root no longer owns subscriptions.
root.setConnected(false);
// @ts-expect-error Owners control attachment.
HtmlDomApi.notifyAttach(document.body);
// @ts-expect-error Use the Lit adapter for async directives.
import {AsyncDirective as _AsyncDirective} from '@mnjs/html/async-directive';

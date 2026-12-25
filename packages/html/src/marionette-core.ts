/**
 * @license
 * Adapter derived from Marionette's MIT-licensed lit-html adapter.
 * Copyright (c) 2020 Paul Falgout
 * See THIRD_PARTY_NOTICES.md for its complete license and provenance.
 */
import {_ChildPart} from './renderer.js';

// Each element owns one bounded range. The weak key allows collection of
// abandoned roots. Appended Region and CollectionView children stay outside it.
const contents = new WeakMap<Element, _ChildPart>();

/** Commit a template through Marionette's DOM API, without a render wrapper. */
export function setContents(el: Element, value: unknown): void {
  let part = contents.get(el);
  if (!part) {
    const start = el.ownerDocument.createComment('');
    const end = el.ownerDocument.createComment('');
    el.replaceChildren(start, end);
    part = new _ChildPart(start, end, undefined);
    contents.set(el, part);
  }
  part._$setValue(value);
}

// Region clearing can remove renderer markers as well as ordinary contents.
// Invalidate the part at that ownership boundary, not on every template update.
function detachContents(el: Element): void {
  contents.delete(el);
  el.replaceChildren();
}

/** Install with runtime.setDomApi(HtmlDomApi). Requires Marionette >= 5.0.1. */
export const HtmlDomApi = {setContents, detachContents};
export default HtmlDomApi;

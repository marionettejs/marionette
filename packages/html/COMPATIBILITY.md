# HTML 2 contracts

The complete public inventory is in the [reference](guide.md). The standalone renderer requires a browser DOM. The optional adapter has no runtime core import. The supported integration starts with Marionette 5.0.1. Test current core using the checkout's packed artifacts.

## State-preserving moves

The retained `repeat`/`insertPart` algorithm feature-detects native `moveBefore` **only for same-parent content moves**. Its own empty start/end comment markers use `insertBefore`; actual content retains native state-preserving movement. Feature/parent checks happen once per range. New nodes and other transfers continue using `insertBefore`. Same-parent movement satisfies the native equal-root and existing-parent constraints without a new recovery path. Unsupported browsers use the established fallback.

With native support, a focused input retains its focus and input selection during a keyed move. A document Selection inside a moved `contenteditable` element can collapse even when focus survives. Keep active rich-text editors stationary or manage their selection in the host. Custom elements with `connectedMoveCallback` receive a move callback; custom elements without it still receive the native legacy disconnect/connect callbacks. The fallback preserves node identity but does not promise focus or iframe state preservation. No claim is made that ordinary media playback otherwise always resets.

HTML 2 requires neither `moveBefore` nor `Symbol.dispose`. For current browser support and movement semantics, see [DOM move algorithm](https://dom.spec.whatwg.org/#concept-node-move), [MDN moveBefore](https://developer.mozilla.org/en-US/docs/Web/API/Element/moveBefore), [MDN compatibility data](https://github.com/mdn/browser-compat-data/blob/main/api/Element.json).

Use one copy of HTML 2 per application tree. The [migration guide](MIGRATION.md) covers removed APIs. For Lit-specific functionality, use the separate Lit adapter with Lit template tags.

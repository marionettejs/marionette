# Moving from HTML 1 to HTML 2

Install with `npm install --save-exact @mnjs/html@2.0.0` and upgrade an entire View tree together. Check for multiple copies with `npm ls @mnjs/html`. Do not combine directive results across major versions, build conditions or renderers. Applications that need the original surface can keep 1.0.1 while migrating.

Destroy the old View tree before switching providers. Install `HtmlDomApi` on a fresh `createMarionette()` runtime and define the new Views there. On an existing runtime, `setDomApi` merges methods and can leave the previous provider’s `notifyAttach` and `notifyDetach` callbacks in place.

## Keep the work synchronous

Use ordinary expressions for `choose` and `when`. Replace `ifDefined(x)` with `x ?? nothing`. Use arrays or generators for `map`, `range` and `join`. Preserve laziness for large lists. Replace `guard` with owner memoization or a synchronous directive when per-slot state matters.

```js
import { html, noChange } from '@mnjs/html';
import { Directive, directive } from '@mnjs/html/directive';

const display = directive(class extends Directive {
  render(amount) {
    if (amount === this.last) return noChange;
    this.last = amount;
    return amount.toFixed(2);
  }
});
export const total = n => html`<output>${display(n)}</output>`;
```

For `classMap` or `styleMap`, compute a complete class or style only when this template owns it. With shared tokens, use a View hook or Lit's helpers. Use `ui` for `ref`, a detached child View for `cache` and `repeat` for reorderable rows. An element slot now throws `MN_HTML_ELEMENT_BINDING`. There is no public range mutation API, `directive-helpers` entry or `directive.js` alias. Bind one child, property or attribute at a time. Read the standalone root through its observation-only handle.

Use explicit template branches for static tags and inline `<math>` for simple math. A trusted `template.content.cloneNode(true)` can replace `templateContent` when a fresh clone is appropriate. Use Lit for a MathML tag function, static composition, or trusted SVG and MathML helpers. Browser code can omit `isServer`. Replace development-only sanitizer and debug hooks with application checks and browser tools. HTML 2 retains its Trusted Types policy and ordinary escaping in both builds.

## Own streams in a View

Parse protocol messages, validate the component registry and route actions outside the renderer. Apply partial snapshots by stable ID. Keep draft data separate from incoming labels. Unsubscribe on detach, resume with a current snapshot on attach and stop on destruction. For outstanding requests also cancel or ignore obsolete results. Do not alternate plain and `live` bindings for the same input. A matching live DOM value can leave the earlier plain value cached.

Only `renderBefore` remains from the render options. Move `host`, `creationScope`, `isConnected`, `setConnected`, `notifyAttach` and `notifyDetach` consumers to owner-managed lifecycle or Lit. The HTML adapter never notifies directives about View attachment.

## Change a standalone root

Before switching majors, stop the old producers and clear the old range using the old renderer, its own `nothing` and the original options. Release any subscriptions. Mount HTML 2 in a **fresh container** with a fresh `renderBefore` anchor if used. Clearing markup alone can leave the old root cached on the container or anchor. Leave other owners' nodes intact.

## Recover after a failed list update

A setter or directive can throw after `repeat` has already removed rows. Correct the input first. An ordinary retry can try to remove the same row twice. There is no rollback. Choose the smallest owner you can replace.

- **Standalone list root.** Call `render(nothing, root)` and then `render(list(correctedRows), root)`. Pass the original boundary options to both calls if used.
- **List within a larger template.** From the first render, wrap just the list with `keyed(generation, repeat(rows, keyOf, rowTemplate))`. Increment `generation` before the corrected render. Editors outside that slot retain their nodes.
- **Marionette.** Keep the list in its own Region. Show a fresh View with corrected data using `region.show(new ListView({ collection: correctedCollection }))`. Keep drafts that must survive replacement in the parent.

## Update TypeScript imports

Import the read-only `Part`, `ChildPart` and `AttributePart` types from `@mnjs/html/directive`. For `BooleanAttributePart` or `PropertyPart`, narrow `AttributePart` by `PartType`. Use `ReturnType<typeof render>` for the old `RootPart` and `typeof render` for the call signature. The former `Renderer`, `ElementPart`, `MathMLTemplateResult`, `SanitizerFactory` and `ValueSanitizer` root exports are gone. Use Lit for element slots or MathML templates and validate dangerous sinks in the host.

## Use the Lit adapter for asynchronous templates

Install `@mnjs/adapters` compatible with your core and `lit-html@3`. For a new runtime, import **all** template values from Lit. The following example expects a promise of text. Pass it as `new Status({message})`.

```js
import { createMarionette } from 'marionette';
import LitDomApi from '@mnjs/adapters/dom/lit-html';
import { html } from 'lit-html';
import { until } from 'lit-html/directives/until.js';

const mn = createMarionette();
mn.setDomApi(LitDomApi);
export const Status = mn.View.extend({
  initialize({ message }) { this.message = message; },
  templateContext() { return { message: this.message }; },
  template: ({ message }) => html`<output>${until(message, 'Loading')}</output>`,
});
```

Use `lit-html/async-directive.js` and `lit-html/directives/async-append.js` or `async-replace.js` for the corresponding producers. Keep View monitoring enabled and configure Regions on that same runtime. Lit connection changes do not cancel network requests. Standalone apps can use Lit's own `render` and options directly. HTML 2 event bindings remain unsupported. Use Marionette events or Lit's own event syntax in a Lit tree.

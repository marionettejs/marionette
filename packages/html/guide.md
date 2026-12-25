# HTML 2 reference

HTML 2 renders browser updates synchronously. Install it with `npm install --save-exact @mnjs/html@2.0.0`. Start with `MIGRATION.md` in the installed HTML 2 package if your current templates hold subscriptions or use element bindings. Choose one renderer per owned tree.

| Import | Runtime exports |
| --- | --- |
| `@mnjs/html` | `html`, `svg`, `render`, `nothing`, `noChange` |
| `@mnjs/html/marionette` | `HtmlDomApi` (also default), `setContents` |
| `@mnjs/html/directive` | `Directive`, `directive`, `PartType` |
| `@mnjs/html/directives/repeat.js` | `repeat` |
| `@mnjs/html/directives/keyed.js` | `keyed` |
| `@mnjs/html/directives/live.js` | `live` |
| `@mnjs/html/directives/unsafe-html.js` | `unsafeHTML` |

## Rendering

Use a tagged template with a fixed structure. Put changing values in its expression slots.

```js
import { html, render, nothing } from '@mnjs/html';

const container = document.createElement('section');
const content = (name, disabled) => html`
  <p>Hello, ${name}</p><input .value=${name} ?disabled=${disabled}>
`;
render(content('<Sam>', false), container);
const input = container.querySelector('input');
render(content('Ada', true), container);
const reusedInput = container.querySelector('input');
render(nothing, container);
```

| Position/value | Behavior |
| --- | --- |
| Child text | Primitives render as text. `null`, `undefined`, `nothing` and the empty string render no child content. Booleans render as text. |
| Nested template / iterable | Renders the result or its items. Plain iterable order is positional. Use `repeat` when identity follows a key. |
| DOM Node | Inserts the supplied node. The caller is responsible for its provenance and ownership. |
| `name=${value}` | Sets an attribute. `nothing` removes it. `null`/`undefined` contribute empty strings. Multiple expressions in one attribute are supported. |
| `.name=${value}` | Assigns a property. Validate dangerous sinks such as `innerHTML` in the application. |
| `?name=${value}` | Toggles a boolean attribute according to truthiness. |
| `noChange` | Leaves the existing committed value unchanged. |

Standalone `render` appends its first range to the container. To stop before a sibling, supply `{renderBefore: anchor}` every time and leave that anchor in place. It must belong to the container. Reuse the same root and boundary. `render(nothing, container, options)` empties the range. The returned handle exposes the parent and boundary nodes for observation. Leave range mutations to the renderer.

## Choosing a DOM integration

Use `@mnjs/html/marionette` with this package's template results when Marionette
should own events and lifecycle. Use the existing `@mnjs/adapters/dom/lit-html`
with upstream Lit template results when the application deliberately uses Lit.
Native HTML-string templates can keep the default DomApi; do not install a
template adapter without matching the values it consumes. This package does not
change an application's configured renderer or adapter automatically.

## Marionette integration and ownership

Configure an isolated runtime before constructing its Views. The default renderer
still calls `template(data)` without a View receiver; expose View-derived values
through `templateContext`. The DOM adapter handles the returned template result.

```js
import { createMarionette } from 'marionette';
import { html } from '@mnjs/html';
import HtmlDomApi from '@mnjs/html/marionette';

const mn = createMarionette();
mn.setDomApi(HtmlDomApi);
const Counter = mn.View.extend({
  initialize() { this.count = 0; },
  templateContext() { return { count: this.count }; },
  template: ({ count }) => html`<button type="button" class="increment">${count}</button>`,
  events: { 'click .increment'() { this.count++; this.render(); } }
});
const host = document.createElement('main');
const region = new mn.Region({ el: host });
const counter = new Counter();
region.show(counter);
counter.el.querySelector('button').click();
region.destroy();
```

Use View `events`, `triggers` and `ui` for interactions. Dynamic `@event` bindings,
ordinary dynamic `on*` attributes, and browser-known native handler property or
boolean bindings throw `MN_HTML_EVENT_BINDING`. Ordinary data properties such as
`.one`, case-sensitive callback properties `.onChange`/`.onClick`, and boolean
attributes such as `?online` remain valid. Lowercase native `.onchange`/`.onclick`
and case-insensitive HTML `?onClick`/`onClick` bindings remain rejected. Static markup is
trusted author code; these restrictions are not a security sandbox.

`setContents(element, result)` first replaces existing contents, without hydration.
Subsequent calls update one bounded range; children appended after its end marker
remain outside renderer ownership. This supports root-level CollectionView child
Views. Keep template-defined Region placeholders empty; show a loading View
in the Region instead of interpolating its contents. Let [Regions](https://marionettejs.com/docs/api/region/)
own child View replacement rather than overwriting their DOM externally.


A Region can detach and re-show a View with its DOM intact. The HTML adapter has no attach or detach notification hooks. Use View lifecycle events for subscriptions. `HtmlDomApi.detachContents(el)` discards the range and clears **all** children, including appended nodes. Release any owned children first. A later commit starts fresh. A synchronous callback failure propagates. Validate rows before rendering and recreate a failed View when necessary. There is no general rollback. Keep drafts in the owner if they must survive replacement.

## Directives and identity

```js
import { html, render, nothing } from '@mnjs/html';
import { repeat } from '@mnjs/html/directives/repeat.js';
import { live } from '@mnjs/html/directives/live.js';

const list = document.createElement('section');
const rows = items => html`<ul>${repeat(items, item => item.id,
  item => html`<li data-id=${item.id}><input .value=${live(item.label)}></li>`)}</ul>`;
render(rows([{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }]), list);
const firstRow = list.querySelector('[data-id="a"]');
render(rows([{ id: 'b', label: 'Two' }, { id: 'a', label: 'Updated' }]), list);
const movedRow = list.querySelector('[data-id="a"]');
render(nothing, list);
```

Use unique stable keys for `repeat`; changing a key means a different item.
Node identity is preserved through supported keyed moves. Native same-parent
`moveBefore` is used when available; the fallback preserves identity but does not
promise focus, selection, iframe or playback-state preservation.


Use `live` consistently on controlled bindings. It compares the current DOM value, so passing a stale server snapshot can overwrite a draft. Store edits in the owner first. Keep ordinary bindings for uncontrolled inputs. A custom synchronous directive can keep per-expression state and return `noChange` to skip an update. Implement `render` and optionally `update(part, args)`. Observe the part without retaining or mutating it. Use a View for subscriptions or timers.

## Security and builds

Text and attribute expressions are escaped by the DOM. Validate property sinks, URLs and supplied Nodes in the host. `unsafeHTML` accepts a trusted HTML string and bypasses ordinary text escaping. Keep remote payloads out of it. The package provides no sanitizer.

Imports capture `document` and register the `mnjs-html` Trusted Types policy when
supported. A strict CSP must permit that policy name, for example
`require-trusted-types-for 'script'; trusted-types mnjs-html`. Policy denial fails
closed during import. Deduplicate package copies instead of allowing duplicate
policy names to mask a bundle problem.

The default export condition selects production output; `development` selects
readable diagnostics. Keep templates, directives and helpers on one package
version and one condition. Mixing engines or build conditions is unsupported.

A single-expression property binding such as `.footer=${foreignTemplate}` may
pass an upstream Lit template object unchanged to a custom-element setter in both
builds. This is opaque application data, not shared renderer interoperability.
Foreign directives and foreign templates in child, attribute or compound property
positions remain unsupported and diagnosed in development.

In a child slot, `keyed(newKey, noChange)` clears the old key's content and ownership; `noChange`
does not preserve content across a changed key. With the same key it retains the
existing content. Keep the same key to retain the subtree. Changing an attribute or property key restarts its nested directive state without resetting adjacent interpolations.


## Types

The root exports `TemplateResult`, `HTMLTemplateResult`, `SVGTemplateResult`, `RenderOptions` and `RenderRootNode`. For read-only binding observations, import types `Part`, `ChildPart` or `AttributePart` from `@mnjs/html/directive`. Include DOM declarations in your TypeScript project.

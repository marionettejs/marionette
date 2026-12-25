# @mnjs/html 2

Browser templates with synchronous, bounded updates. Marionette owns events, children and resource lifetimes. See the [reference](guide.md) and [migration guide](MIGRATION.md). Install the renderer with npm.

```sh
npm install --save-exact @mnjs/html@2.0.0
```

See [application integration](INTEGRATION.md) for View and Region ownership.

## Use with Marionette

```js
import { createMarionette } from 'marionette';
import { html } from '@mnjs/html';
import HtmlDomApi from '@mnjs/html/marionette';

const mn = createMarionette();
mn.setDomApi(HtmlDomApi);

const Counter = mn.View.extend({
  initialize() { this.count = 0; },
  templateContext() { return { count: this.count }; },
  template: ({ count }) => html`<button class="increment">${count}</button>`,
  events: {
    'click .increment'() { this.count++; this.render(); },
  },
});

const region = new mn.Region({ el: document.querySelector('#app') });
region.show(new Counter());
```

Use Marionette `events`, `triggers`, and `ui` for View-owned interactions. `@click=${handler}`, `.onclick=${handler}`, and native handler property/boolean bindings throw `MN_HTML_EVENT_BINDING` in both builds. Ordinary dynamic `on*` **attributes** are reserved because browsers can execute them even without a matching JavaScript property. Use `data-*` for custom attributes. Non-handler properties and boolean attributes such as `.one`, `.onboarding`, and `?online` remain supported.


## Plain templates

```js
import { html, render, nothing } from '@mnjs/html';
import { repeat } from '@mnjs/html/directives/repeat.js';

render(html`
  <input .value=${value} ?disabled=${busy}>
  <ul>${repeat(items, item => item.id, item => html`<li>${item.name}</li>`)}</ul>
  ${visible ? html`<p>${message}</p>` : nothing}
`, container);
```


Use `@mnjs/html/marionette` with Marionette 5.0.1 or later. Core is supplied by the application. Standalone rendering requires a DOM and has no Marionette runtime dependency. Keep the package version and build condition consistent throughout each tree.

Leave renderer marker nodes intact. Do not replace the same range with another renderer or use `innerHTML` to clear an active root. For standalone rendering use `render(nothing, container)` with the original boundary options.

## License and provenance

The rendering engine derives from lit-html 3.3.3 (BSD-3-Clause). The DOM adapter derives from Marionette (MIT). See [complete notices](THIRD_PARTY_NOTICES.md) and [source provenance](PROVENANCE.md).

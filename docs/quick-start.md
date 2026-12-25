# Install and render a View

This guide belongs to the installed Marionette package. Supported consumer Node LTS lines are 22.22.2+ (22.x), 24.15.0+ (24.x) and 26.x, with required installed-package verification at each floor and latest patch. Use the latest patch of a supported line. Optional companions have their own requirements; `@mnjs/router` requires Node 24.15.0 or newer. The [documentation index](readme.md) routes to the bundled guides.

## Create a new project with the starter

Run `npx marionette@latest create my-app` to create **Small victories**, a Vite
app with a View, a Region and an interaction test. Run `cd my-app`, `npm install`
and `npm run check`, then `npm run dev`. Commit the completed lockfile before
using `npm ci`. The starter enables [View wiring lint](tooling.md#lint-javascript).

To build a single View by hand instead, follow the steps below.

## Install matching packages

Use matching versions of `marionette`, `@mnjs/utils`, and `@mnjs/radio` to preserve their shared runtime identity. Optional Data has a nonoptional Utils peer `^5.0.1`; Adapters supports core `^5.0.1`. Neither requires an identical package version. Keep one shared Utils instance across core, Radio, and Data. Pin the selected versions explicitly for reproducible installs. The independently versioned renderer below does not need `@mnjs/adapters`.

## Create the project

For a greenfield project with no stack chosen, this is the recommended Vite and `@mnjs/html`
setup. In an existing project, follow its compatible renderer, data runtime, router,
build setup, and architecture. For a whole application, page, or composed feature,
continue with the compact [composition starter](guides/composition.md) after the
first render below. It combines managed Views/Regions, lists and feature readiness,
with focused links for deeper needs; the first View is not a complete application template.

`@mnjs/html` is independently versioned from core. This recipe pins version `2.0.0`. For an existing app, check the [installed HTML version](packages/html.md) first.

Create a project directory:

```sh
mkdir marionette-example
cd marionette-example
npm init -y
npm pkg set type=module scripts.dev="vite" scripts.build="vite build"
npm install --ignore-scripts --save-exact marionette@5.3.0 @mnjs/utils@5.3.0 @mnjs/radio@5.3.0 @mnjs/html@2.0.0
npm install --ignore-scripts --save-dev vite@8
```

The Vite command selects the latest release within the supported Vite 8 major. Commit the generated `package-lock.json` and use `npm ci` to reproduce that dependency graph; update Vite as new fixes become available.

This first UI uses `marionette`, `html` from `@mnjs/html`, and its `@mnjs/html/marionette` DOM adapter. Core also depends on `@mnjs/utils` and `@mnjs/radio`; the command pins those dependencies to the same release. `@mnjs/data` is optional and is added in the [data setup guide](integrations/setup.md).

Create `index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Marionette example</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/main.js"></script>
  </body>
</html>
```

Create `main.js`:

```js
import { Region, View, setDomApi } from 'marionette';
import HtmlDomApi from '@mnjs/html/marionette';
import { html } from '@mnjs/html';

setDomApi(HtmlDomApi);

const WelcomeView = View.extend({
  template: () => html`<h1>Hello, Marionette</h1>`
});

const region = new Region({ el: '#app' });
region.show(new WelcomeView());
```

## Run it

```sh
npm run dev
```

Open the address Vite prints. You should see “Hello, Marionette”. `npm run build` produces a production bundle in `dist`.

The View describes the content. The Region renders and mounts it, then owns replacement and destruction. Calling `region.show(anotherView)` replaces the previous View; `region.empty()` destroys the displayed View.

The default renderer calls each template function with its data; `HtmlDomApi` updates the View's contents. Use View `events`/`triggers`/`ui` for interactions. `@mnjs/html` rejects `@event` and event-handler property bindings; ordinary values, attributes and non-handler properties remain template data.

For a manual setup, [enable the optional ESLint rule (MN0042)](tooling.md#lint-javascript) to catch misspelled event handler names, `getUI` keys and Region names.

Continue with the [composition starter](guides/composition.md) for a whole application, page or composed feature; the [learning progression](readme.md#learn-as-the-feature-grows) offers deeper lessons.

### My View renders `[object Object]`

If an `@mnjs/html` template displays `[object Object]`, check for missing renderer
setup. The default DOM API converts the template result object to a string.
Import `HtmlDomApi` from `@mnjs/html/marionette` and call `setDomApi(HtmlDomApi)`
once before creating Views.

# Check and debug an application

Use these checks in the application created by the [quick start](quick-start.md). Marionette includes declarations, an ESLint plugin, and a version-matched diagnostic catalog. They check specific contracts; they do not decide where your application's workflows belong.

## Lint JavaScript

Install the development tools in your application directory:

```sh
npm install --ignore-scripts --save-dev --save-exact eslint@10.11.0 typescript@6.0.3
```

Create `eslint.config.mjs`:

```js
import marionette from 'marionette/eslint';

export default [
  {
    ...marionette.configs.recommended,
    files: ['**/*.js', '**/*.mjs'],
    ignores: ['dist/**', 'node_modules/**']
  }
];
```

The recommended configuration enables `marionette/no-private-framework-members`. It reports recognized access to Marionette internals, such as `view._isRendered`, and directs you toward supported APIs such as `view.isRendered()`. It is a JavaScript analysis rule, not a complete type checker: indirect values or dynamic property names can prevent it from identifying a framework member. It does not prohibit your own private fields or determine whether a service call belongs in a View.

For example, this `interaction.js` uses public APIs and keeps a local interaction in its View:

```js
import { View } from 'marionette';

export const ToggleView = View.extend({
  events: { 'click button': 'toggle' },
  toggle() {
    this.trigger('toggle', this);
  }
});
```

To check literal wiring too, add `rules: { ...marionette.configs.recommended.rules, 'marionette/no-unknown-view-wiring': 'error' }` to the same configuration object. Renaming `toggle()` above without changing `'toggle'` then reports an undeclared handler ([MN0042](api/errors.md#mn0042)). The starter enables this rule when available. With the recommended preset alone, the rule remains opt-in.

For local `View` and `CollectionView` subclasses, it checks method names in `events`, `modelEvents`, `collectionEvents`, `stateEvents` and `childViewEvents`. It skips trigger values, which describe events to emit. With a literal `ui` map it checks `getUI` and `@ui` references in DOM event keys, trigger keys and View Region selectors. With a literal View `regions` map it checks `showChildView`, `getChildView`, `detachChildView`, `getRegion` and `removeRegion`.

The rule checks wiring in leaf Views against local and inherited declarations. It skips wiring in known base classes, function-valued maps and maps with computed keys or spreads. It can miss subclasses selected by computed keys and changes made through aliases or other files.

It checks names only. An assignment like `this.count = 0` supplies that name without proving it callable. Other checks stay active. Replacing `this.ui` makes that map uncertain. Still test rendering and interaction.

In a native subclass, `super()` delegates events and registers Regions before instance fields are initialized. The rule skips event and Region maps declared as class fields, even if you later delegate events explicitly. For automatic setup use prototype declarations such as `View.extend` above. A `ui` field can still supply lookups after rendering.

Lint your JavaScript with the configured rules.

```sh
npx eslint . --max-warnings=0
```

Add other ESLint rules according to your application's needs. TypeScript linting also needs a TypeScript parser and configuration; the configuration above covers JavaScript only.

## Check TypeScript against the installed package

For a browser application built by Vite or another bundler, create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2024",
    "lib": ["ES2024", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": false,
    "types": []
  },
  "include": ["*.ts"]
}
```

Adjust `include` to match your source directories. Node applications need configuration suited to their module system. The package supplies its own declarations; do not install declarations for Marionette v4 or alias the package to repository source files.

This `screen.ts` checks a Region and View against the installed declarations:

```ts
import type { RegionInstance, ViewInstance } from 'marionette';

export function showScreen(region: RegionInstance, view: ViewInstance): void {
  region.show(view);
}
```

Use instance types such as `RegionInstance` and `ViewInstance` in annotations; the `Region` and `View` exports are constructors. Run the compiler independently of the bundler:

```sh
npx tsc -p tsconfig.json
```

For example, passing a string to `region.show()` produces a type error because that method expects a View. A successful build may only mean that TypeScript was transformed into JavaScript; run the type check explicitly. Types do not prove that a selector exists, an event happens at the intended time, or a workflow has the right owner.

For typed initialization, DOM handlers, state and lifecycle results, follow [Use TypeScript](guides/typescript.md).

## Look up a diagnostic

ESLint shows a rule ID. Look up `marionette/no-private-framework-members` as [MN0040](api/errors.md#mn0040) and `marionette/no-unknown-view-wiring` as [MN0042](api/errors.md#mn0042). The same missing event handler can raise [MN0019](api/errors.md#mn0019) at runtime.

When an error includes a code such as `MN0003`, use the lookup helper shipped with the same package:

```sh
node node_modules/marionette/skills/marionette/scripts/docs.mjs --diagnostic MN0003
```

The result includes the catalog explanation and any documented recovery guidance. Use the code from the actual error, preserve its stack trace, and read the associated API contract before changing the code. The [agent guide](agents.md#local-contract-lookup) explains lookup when a package lives in an external store.

For runnable interaction, replacement, readiness and teardown tests, follow [Test an application](guides/testing.md).

## Debug the failing boundary

1. Identify the installed version and configured renderer or data provider. A DOM, template, or persistence problem may belong to that integration.
2. Reproduce the operation with the smallest relevant owner: a local edit in its View, a replacement in its Region, or readiness and shared coordination in its Application.
3. Inspect public state such as `view.isRendered()`, `view.isAttached()`, and `view.isDestroyed()`. Observe lifecycle events instead of reading internal flags. For asynchronous operations, retain and inspect the returned Promise so a failure remains visible.
4. Test the user-visible outcome and teardown. For a replaced panel, verify that the old panel is removed and its owned subscriptions stop reacting. For a failed start, verify the intended error UI and retry behavior.

Use browser developer tools for the actual DOM, network, and event timing. Lint, declarations, and diagnostic lookup complement those checks. None measures architectural quality or proves that an agent understood the documentation; use the [ownership guide](architecture.md) and review observable behavior for that.

## Agent installation

Run `npx marionette@latest skill` from the repository root. The [project
skill](agents.md#project-skill) finds the application's installed documentation,
including in workspaces with multiple versions. Use
`npx marionette@latest skill --refresh` to update an unchanged loader.
The command preserves local edits and earlier manual copies of the full
`skills/marionette` folder. Review and move those copies aside before installing.

The package's own `skills/marionette` folder contains the application guidance
and offline lookup helper. Reading its `SKILL.md` directly also works.

The `marionette` plugin is distributed through repository marketplaces, separately from the npm package. Its version tracks the loader and connection, independently of the framework. The plugin locates the application's installed package and loads that package's skill; it does not bundle a newer copy of the API instructions. In a Codex client supporting Git or local-folder marketplaces, add a local checkout with `codex plugin marketplace add /absolute/path/to/checkout`, or add the Git marketplace with `codex plugin marketplace add marionettejs/marionette --ref master --sparse .agents/plugins --sparse plugins/marionette`, then install Marionette using the client's plugin interface. The repository also includes Claude Code and Cursor marketplace manifests.

For Git, commit-pinned, local-folder, and workspace updates, follow the
[plugin update instructions](https://github.com/marionettejs/marionette/blob/master/plugins/marionette/README.md#keep-it-updated).
Refresh the installed plugin as described there before restarting the ChatGPT
desktop app; restarting alone can leave cached files unchanged.

The loader recognizes `backbone.marionette` 4.x as a v4 installation and identifies older releases separately. Keep existing application work on its v4 contracts. For migration, choose the target v5 release and read that release's [migration guide](guides/migration.md); installing the plugin does not upgrade the application. When both packages are present, select guidance based on the feature's imports.

The project loader and installed package support local lookup without MCP. The plugin can also use the hosted connection, subject to the identity check below. A release without a packaged skill needs its own documentation or exact source revision.

## Hosted documentation MCP

The plugin's connection is `https://mcp.marionettejs.com/mcp`. Before searching it, read the `marionette://catalog` resource. Compare both `provenance.packageVersion` and `provenance.sourceRevision` with the application's installed package and `docs-manifest.json`. A matching version alone does not establish the same contract, including when the hosted catalog serves a development candidate. Follow the catalog's `requestIdentity` field for required tool arguments. Pass the exact `version`; for a development candidate, also pass the matching `sourceRevision` on search and read calls, including `search_docs`, `search_sections`, and retrieval of their returned IDs. Do not use a latest-version alias.

A reused prerelease version can contain different contracts. A manifest with `sourceDirty: true` includes changes beyond that revision, so its local docs remain authoritative. If either revision is unavailable, the identities differ, or the service is unavailable, use installed Markdown and the local helper. Hosted results do not override the installed artifact's contract. The project skill requires no hosted connection; disable the bundled server only through your client's supported settings if using the plugin without MCP.

# Work with an agent

Use the docs bundled with the application's installed Marionette package. For framework changes, follow the repository's contributor guidance.

## Create a new app

For a new Vite project, run `npx marionette@latest create my-app`, then
`cd my-app`, `npm install` and `npm run check`. Read the generated
`AGENTS.md` before editing. For an existing app, start with its installed package.

## Find the installed contract

Check the installed package name and version first: **`marionette`** is the v5
package; **`backbone.marionette`** is the legacy package. V5 core requires neither
Backbone nor jQuery; Backbone Models and Collections integrate through optional
adapters. For installed `backbone.marionette` 4.x, preserve v4 contracts unless
upgrading; older releases need their own version-specific guidance. If both
packages are installed, check which entrypoint the feature imports.

From the application directory, resolve the package the feature imports. For v5:

```sh
node -p "require.resolve('marionette/package.json')"
```

For the legacy package instead:

```sh
node -p "require.resolve('backbone.marionette/package.json')"
```

Read the selected package's version and use its matching documentation. The paths
below apply only to v5 and are relative to the installed `marionette` package's
`docs/` directory. For rendering, observation or persistence changes, check the
configured renderer or data provider. Inspect the existing project before choosing
its renderer, data runtime, router, build setup, or architecture; follow compatible
existing choices. With no stack chosen, use the [Vite quick start](quick-start.md)
with `@mnjs/html` for rendering. Add [@mnjs/data](integrations/setup.md)
for observable records or shared state; plain object snapshots are sufficient when
observation is unnecessary. After the first render, continue with the whole-application
route below for managed composition and feature coordination.

Shared API names such as `View.extend`, regions, triggers, `modelEvents`, and
`CollectionView` remain valid in v5, but do not guarantee shared behavior: verify
the v5 contract. For v4 upgrades, read the [migration guide](guides/migration.md).

If installed docs are absent, obtain the exact release or known source revision. Current website docs may describe a different version.

For named URLs and feature-owned route transitions in a new application, use optional `@mnjs/router`; first check its browser and Node requirements in [routing](guides/routing.md). Preserve an existing host router.

<!-- task-routes:start -->
| Task | Start with |
| --- | --- |
| Build an application, page, or composed feature | [Composition starter](guides/composition.md) |
| Install and render a first View | [Quick start](quick-start.md) |
| Migrate from another UI framework | [Framework migration](guides/framework-migration.md) |
| Migrate an existing v4 application | [Migration guide](guides/migration.md) |
| Test interaction, readiness, or teardown | [Consumer testing](guides/testing.md) |
| Choose ownership and lifetimes | [Architecture](architecture.md) |
| Bind a DOM event or trigger | [DOM events](api/shared/view-bindings.md#dom-events) |
| Read or rebind named DOM elements | [UI bindings](api/shared/view-bindings.md#ui-bindings) |
| Load local data, suppress stale results, or retry | [Local requests](guides/async-requests.md) |
| Edit a model or retain a draft | [Local editing](guides/local-editing.md) |
| Prepare, start, restart, or stop a feature | [Application](api/application.md) |
| Restart while retaining a draft or shell | [Retained restart](guides/retained-restart.md) |
| Enhance existing markup | [Existing HTML](guides/existing-html.md) |
| Embed a feature in another UI | [Existing UI](guides/existing-ui.md) |
| Build a feature with @mnjs/router | [Routed HTML feature](packages/router.md) |
| Use @mnjs/html templates and directives | [HTML guide](packages/html.md) |
| Build a form with @mnjs/formkit | [FormKit authoring](packages/formkit.md) |
| Connect URLs and destination lifetimes | [Navigation](guides/routing.md) |
| Show, replace, or retain child UI | [Region](api/region.md) |
| Render, filter, or sort repeated children | [Lists](guides/lists.md) |
| Share observable data and state | [state](api/shared/state.md) |
| Connect events and clean up subscriptions | [Events](api/shared/events.md) |
| Connect channels and request/reply handlers | [Radio](packages/radio.md) |
| Configure a renderer or another data layer | [Configuration scope](api/runtime.md#choose-a-configuration-scope) |
| Write typed options, handlers, or lifecycle hooks | [TypeScript guide](guides/typescript.md) |
| Check types, lint, or diagnose a failure | [Application tooling](tooling.md) |
| Integrate an imperative control | [Widgets](guides/widgets.md) |
| Check keyboard, focus, or rendering safety | [Accessibility and rendering](guides/accessibility-rendering.md) |
| Build and deploy an application | [Production](guides/production.md) |
<!-- task-routes:end -->

## Build a form with @mnjs/formkit

Check the optional `@mnjs/formkit` package’s version separately from Marionette. Start with `node_modules/@mnjs/formkit/guide.md` in the application. See the [FormKit reference](packages/formkit.md) for installed paths and version-matched source links.

Use a View to own a real form with `novalidate`; attach one FormKit session in `initialize` and forward the native submit event. Let the View and its Regions own placement and lifecycle. Use field Views for controls placed by the View, and schema fragments for sections clearer as data. Let FormKit validate before your application saves. Use the session’s `setValues()` to change form values and the field View’s `updateField()` to change its options without rerendering the form.

If incoming values can race with edits, read “Observe captured commits and wait for pending edits” in `node_modules/@mnjs/formkit/readme.md`. The application decides which value to keep when both sides change the same field. Handle application queues separately and skip the write if the View is destroyed.

Test through the UI: invalid submit writes nothing, a corrected submit saves once, an in-place update to another field preserves pending input and focus, and replacing the Region cleans up its children.

## Apply the contract

Default to Views/Regions and CollectionView child Views for data-driven lists; this is a design default, not a core API requirement. Simple/static owning templates remain valid. Native delegation can handle inserted descendants but insertion does not create managed child Views. See [architecture](architecture.md#let-views-and-regions-manage-presentation) for renderer ownership, supported integrations and cleanup.

With [@mnjs/data](packages/data.md#collection-events), reserve `add`, `remove`, `update`, `reset`, `sort`, and `destroy` for data operations. Collections forward member events, so use domain-specific custom names to avoid triggering structural CollectionView updates. Pass the emitting Model as the first argument, for example `model.trigger('task:reset', model)`.

Use Application for coordinated readiness/lifetime, not merely because a request or URL exists. [Architecture](architecture.md#choose-what-survives-an-operation) distinguishes stop, restart, destruction and later work; [local requests](guides/async-requests.md) covers ongoing races/retry. Keep local editing in its View when appropriate. Verify the changed interaction and teardown, distinguishing executed checks from source inspection.

When a bug report describes several symptoms and evidence is available, consider adding this instruction to the task.

> Check each distinct reported behavior before changing production code. If every condition is already correct, resolving the report without modifying production code is a successful outcome. Otherwise, repair the confirmed unmet conditions and preserve the working behavior.

If reproduction is blocked, state what the evidence shows and what remains unverified. After fixing confirmed issues, rerun the relevant checks.

## Project skill

Run this command from the repository root.

```sh
npx marionette@latest skill
```

The explicit tag works even when an older local release has no command.
npm may download the launcher into its cache. The installer leaves your project's
dependencies, instructions and global skills alone.

The command installs a loader and checksum in `.agents/skills/marionette` and
`.claude/skills/marionette`. A direct `.claude/skills` link to `../.agents/skills`
shares a single installation. Invoke `$marionette` in Codex or `/marionette` in
Claude Code. Other clients have their own discovery rules.

Give the agent the application directory. To check a workspace app yourself,
run this from the repository root with the path to that app.

```sh
node .agents/skills/marionette/scripts/locate.mjs --project apps/web
```

Follow the returned `skillPath` for the package the feature imports. The loader
follows application upgrades automatically. Use this command to update the loader itself.

```sh
npx marionette@latest skill --refresh
```

Refresh replaces only untouched copies managed by this command. It preserves
local edits and older manual copies of the full package skill. If either folder
already contains one, review your changes and move that copy aside before
installing. Keep links managed by another installer under its control.

## Local contract lookup

Direct Markdown reading is supported. If using the installed skill's helper, choose one lookup from the application directory:

```sh
node <skill>/scripts/docs.mjs --section docs/api/view.md#local-interaction-and-feature-coordination
```

Replace `<skill>` with the directory containing the returned `skillPath`, typically the application's installed `node_modules/marionette/skills/marionette`. The project loader contains only the locator. A section link reads that contract directly. You can also select a named section with `--page docs/api/shared/view-bindings.md --section 'UI bindings'`. Use `--symbol Export.member` for signatures and primary section IDs in `primarySections`, `--search 'query'` when the location is unknown, or `--page SOURCE` for a full page. `--list` lists pages; it is optional. An external package store needs `--package-root <physical-directory>`.

A symbol result lists primary contract section IDs in `primarySections` and incidental code mentions in `sections`. Primary routes can span several sections. An empty primary list means no member route has been assigned. `contracts` retains all applicable section IDs and diagnostic codes, including general guidance. Pass a section ID to `--section` to read it.

The helper checks the bundled manifest and hashes and reports the installed version and source revision. These identify the docs read; they do not verify the implementation.

For [skill/plugin installation](tooling.md#agent-installation) or [hosted MCP identity checks](tooling.md#hosted-documentation-mcp), follow application tooling.

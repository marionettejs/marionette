Historical v5 issue and PR numbers through the repository cutover refer to
[`marionettejs/marionette-develop`](https://github.com/marionettejs/marionette-develop).
Existing commit hashes and subjects are unchanged; bare `#N` references in those
commits belong to that development history. See the
[dated cutover record](https://github.com/marionettejs/marionette-develop/blob/master/evidence/repository-cutover-2026-10-09.md) and
[immutable evidence relocation map](https://github.com/marionettejs/marionette-develop/blob/cdab74bf19d705900432fa94001dd6ca88af1a85/evidence/repository-relocation.json).

For the current v4 → v5 changes and replacements, see the
[migration guide](docs/guides/migration.md). Entries below describe each release
at the time it shipped; older prerelease APIs may have been superseded.

### @mnjs/router 0.3.2

> Back said “I’m here!” before we got there.

* A pending `router.back()` now resolves to `false` when you call `router.stop()`
  or `router.destroy()`, even if the driver finishes the trip later (#3915, #3971).

### v5.3.0

> The AI elves got a little carried away this Christmas. Marionette 5.3.0 gives your coding agent a skill, a place to start, and a few ways to catch its own mistakes.

* Run `npx marionette@5.3.0 skill` at the project root to install the Codex
  and Claude Code loaders. They point to the skill in the package your app
  imports. Use `skill --refresh` to update an unmodified installation (#3975).
  The locator now finds `@mnjs/test` alongside HTML, FormKit and Router.
* Run `npx marionette@5.3.0 create my-app` to start **Small victories**, a
  Vite app with a View, a Region and a first interaction test. In the new
  directory, run `npm install` and `npm run check`. Commit the completed
  lockfile before switching to `npm ci` (#3976, #3978).
* New starter apps enable `marionette/no-unknown-view-wiring` to catch
  misspelled handler, UI and Region names in literal View wiring (#3973).
  Existing apps can opt in (see `MN0042`). The recommended preset is unchanged.
* Fix `LitDomApi.detachContents()` in `@mnjs/adapters`. Clearing a container
  disconnects directives and discards the old render range, so a CollectionView
  can render again after showing an empty View. Use `notifyDetach()` to keep
  the contents for reattachment (#3977).
* No application migration is required from 5.2.1. Keep `marionette`,
  `@mnjs/radio` and `@mnjs/utils` aligned at **5.3.0**. Data and Adapters
  also ship at **5.3.0** and retain their `^5.0.1` peers on Utils and core,
  respectively. HTML, FormKit, Router and Test are versioned separately.
* The five packages retain the Node engine range `^22.22.2 || >=24.15.0`.
  The starter targets Node 22.22.2+ on 22.x, 24.15.0+ on 24.x, or 26.x.

### @mnjs/formkit 0.2.1

> We asked the form what changed. For once, the answer wasn’t “everything.”

* Keep hosted Views and their local state across unrelated edits when plain
  `props` and `bind` data stay equal. Nested changes still refresh the View.
  Callbacks and other opaque values still compare by identity (#3903, #3947).
* Identify conflicting field names and row keys in duplicate declaration
  errors and suggest how to correct them (#3937).
* Reduce repeated work during initial root schema setup. A temporary duplicate
  cleared during setup can now succeed. A duplicate that remains still throws
  before `show()` returns and releases acquired fields. Later `onNode`
  callbacks may run before the error surfaces (#3966).

### @mnjs/router 0.3.1

> We told Santa the locale was optional. Then we made him put it in the address.

* Fix relative child routes under optional locale prefixes and preserve a
  trailing `#` across named redirects. See the [Router changelog](packages/router/changelog.md)
  for examples (#3941, #3936).

### @mnjs/html 1.0.1

> We checked the list twice. Some of the rows we’d crossed off were still hanging around.

* Disconnect directives in removed `repeat` rows and ignore late updates to
  those rows (#3925).
* Release old content and refs when `asyncAppend` is cleared or a replacement
  stream delivers its first value (#3923).
* Preserve the new assignments when two elements swap refs (#3922).
* Restore plain `class` and `style` values when switching back from
  `classMap` or `styleMap` (#3924).

### v5.2.1

> A suspicious number of fixes appeared under the tree this year. Looks like Santa dropped off a new model.

* On native sources that manage their own subscriptions with the built-in
  `off`, `view.stopListening()` now preserves direct `.on()` handlers.
  Direct handlers can outlive the View. Use `listenTo()` for automatic
  cleanup or remove them with `off()`. During `view.destroy()`, binding
  cleanup can also remove direct handlers that match the binding’s event,
  callback and context.
* Prevent duplicate CollectionView rows when an earlier collection handler
  renders the list during an add. On incremental adds, the list reuses a
  manual child for the **same model object** and destroys it on removal.
  A different saved model sharing a draft’s key gets its own row (#3967).
  Keep keys unique by removing the draft by View reference before adding
  the saved model.
* When a custom `isEmpty()` returns true, CollectionView detaches visible
  rows even without an `emptyView`. The rows can be shown again.
* Fire detach hooks only once when a View destroys itself in a
  `replaceElement` Region. Report `MN0041` when `Application.showView()`
  has a root View to show but no Region.
* Allow TypeScript interfaces without index signatures in `@mnjs/data`’s
  `DataApi.get` and `DataApi.has`.
* Reduce allocations when creating Models, adding to Collections and rebuilding
  lists. In a full js-framework-benchmark run against 5.2.0 with the same
  fixture (no `.textContent` change), overall CPU time fell 2.6% and scripting
  time fell 5.4%. Clearing rows took 14.8% less total time and 16.1% less
  scripting time in that workload.
* Move `@mnjs/utils`, `@mnjs/radio`, `marionette`, `@mnjs/data` and
  `@mnjs/adapters` to **5.2.1**. Keep core, Radio and Utils aligned exactly.
  Data’s Utils peer and Adapters’ core peer remain `^5.0.1`. HTML, FormKit,
  Router and the test helpers remain independently versioned.

### v5.2.0

> We took Backbone out of core, and somehow ended up with Skeletor. He’s optional. Apparently we do have a policy about skeletons.

* Add the optional `@mnjs/adapters/skeletor` adapter for Skeletor 4.0.3.
  Views can read model attributes and computed values without altering persisted
  attributes, and CollectionViews follow collection events while retaining
  children for unchanged models. A collection reset still destroys and rebuilds
  the child Views.
* Add `DomApi.setUnsafeHtml` for writing raw, caller-trusted strings into a
  dedicated subtree the caller owns. It does not sanitize markup or manage
  renderer or View lifecycles. Existing rendering entry points are unchanged.
* Reuse immutable candidate build outputs across certification jobs, with
  checks for the exact source, lockfile and toolchain before restoration.
* Move the five coordinated packages `marionette`, `@mnjs/utils`, `@mnjs/radio`,
  `@mnjs/data` and `@mnjs/adapters` to **5.2.0**, with matching core/Radio/Utils
  dependencies. Data's Utils peer and Adapters' core peer retain their
  `^5.0.1` ranges. HTML, Router and the test helpers remain independently
  versioned.

### v5.1.1

> We had barely finished saying “5.1.0” when Vite gave us a reason to say “5.1.1.” The runtime stayed put; the example tooling did not.

* Update Vite to 8.3.7 in the shipped Records example and locked tooling fixtures.
  Setup instructions select the current Vite 8 release and explain committing the
  resulting lockfile for reproducible installs. Vite is example/build tooling,
  not a Marionette runtime dependency.
* Refresh Router guidance for published `@mnjs/router` 0.1.1 and its passing
  Chromium, Firefox and Playwright WebKit coverage. Link the tested source archive
  and document native WebKit fragment/Back differences without changing routing
  behavior. The runnable companion example now checks Router 0.1.1 with published
  Marionette 5.1.0 and HTML 1.0.0.
* Add Node 26 to required consumer LTS verification alongside Node 22 and 24.
  Check installed documentation recipes at each line's floor and latest patch;
  require Node 26 fixtures and recipes against the exact release candidate.
* Move the five coordinated packages `marionette`, `@mnjs/utils`, `@mnjs/radio`,
  `@mnjs/data` and `@mnjs/adapters` to **5.1.1**, with matching core/Radio/Utils
  dependencies. Data's nonoptional Utils peer and Adapters' core peer remain
  `^5.0.1`. HTML, Router and the test helpers keep their independent versions.

Marionette runtime implementation and public APIs are unchanged from 5.1.0.

### v5.1.0

> Apparently, “optional” and “worth a minor release” are not opposites. Marionette 5.1 gives HTML templates and feature-owned routing a proper place in the stack. Two more opinions. Neither compulsory.

Marionette 5.1 brings two independently versioned companion packages into the
recommended path for building new applications:

* **`@mnjs/html`** provides tagged-template rendering, incremental DOM updates,
  keyed lists, and directives, with a DOM API designed for Marionette-owned Views.
  Keep interactions in `events`, `triggers`, and `ui`; let the template describe
  the content.
* **`@mnjs/router`** connects named URLs with feature-owned routes and Application
  lifecycles. Features register their own routes, prepare their data, and manage
  their child Applications without moving every destination into one central
  routing file.
* **Updated guides and agent skills** connect the first rendered View to composed
  and routed features, with executable examples and guidance for testing readiness,
  interactions, and teardown.

The coordinated packages `marionette`, `@mnjs/utils`, `@mnjs/radio`, `@mnjs/data`,
and `@mnjs/adapters` move to **5.1.0**. HTML, Router, and the test helpers retain
their independent versioning. The pre-v1 Router **0.1.1** updates its Catalog
example to HTML and its Desk instructions to accept a compatible Adapters version
instead of pinning 5.0.1. Its runtime and public API are unchanged;
it is published separately from the five coordinated packages. Neither HTML nor
Router becomes a required core dependency. Adapters’ core peer and Data’s nonoptional Utils peer now accept
`^5.0.1`; core, Utils, and Radio keep their exact shared-runtime alignment. Data
uses the shared Utils instance rather than installing a private copy.

Existing compatible renderers, data integrations, and host routers remain
supported. This release introduces no core runtime API changes.

Start with the [quick start](docs/quick-start.md), explore
[HTML templates](packages/html/guide.md), or build a
[routed feature](docs/packages/router.md). Check Router’s documented browser
requirements before adopting it.

### @mnjs/test 1.0.0

* Stabilize the existing mounting, readiness, owned-resource cleanup and optional
  runner APIs. Runtime, declarations and peer requirements are unchanged from 0.2.1.
* Keep non-restoring `scope.reply()` cleanup. Clarify the consequence for long-lived
  owners and how to explicitly re-register a known handler after cleanup.
* Automatic reply restoration is not planned; see closed issues [#3803](https://github.com/marionettejs/marionette/issues/3803)
  and [#3804](https://github.com/marionettejs/marionette/issues/3804).

### v5.0.1

> Apparently owning a View and presenting it are different things. The AI has now read that part. Marionette 5.0.1 fixes lifecycle timing for deferred rows and empty Views, shadow-root containment, retained-row rendering, Behavior UI binding and Radio `replyOnce()` cancellation. The five package versions move together; `@mnjs/utils` and `@mnjs/data` have no source changes. No benchmark victory lap; this is a patch release.

#### Action required when upgrading from 5.0.0

* **Direct Lit adapter use or disabled lifecycle monitoring:** call `notifyAttach(el)`
  even when markup is already connected, or Lit async directives remain disconnected.
  Call `notifyDetach(el)` when releasing that connection, including before handing
  rendered contents to another owner. Monitored View construction and Region
  attachment provide these notifications automatically. See the
  [Lit connection requirements](packages/adapters/readme.md#lit-html).
* **Retained CollectionView rows:** membership/order updates that retain existing
  child Views no longer rerender those rows. Source resets still destroy and rebuild
  rows, even when model objects or keys are reused. If an application relied on
  rerendering retained rows, use row source
  subscriptions such as `modelEvents: { change: 'render' }` or call `row.render()`
  explicitly. Sorting/filtering still recompute presentation. See the
  [CollectionView reference](docs/api/collection-view.md).

#### Package versions

* Release matching 5.0.1 versions of `marionette`, `@mnjs/utils`, `@mnjs/radio`,
  `@mnjs/data`, and `@mnjs/adapters`; keep their exact internal dependencies aligned.

#### Fixes

* Allow Radio `stopReplying()` to cancel a `replyOnce()` registration by its
  original constant value or function, including map and context matching.
* Resolve Behavior UI selectors from the host's retained declarations on populated
  roots, preserving host precedence and existing explicit/render-time binding.
* Keep unattached deferred manual rows out of parent attach/detach propagation until presented,
  including pre-rendered rows, so focus and attachment-scoped work start on insertion.
  Preserve lifecycle for adopted child markup already inside the list. With monitoring
  enabled, eligible late adoption catches up missing attachment after `add:child`
  and before `addChildView()` returns. Direct catch-up sees connected markup;
  callback-driven `sort()` or `filter()` uses normal before/after insertion timing.
  Already-attached external rows still receive detachment when filtering excludes them.
* Propagate monitored attachment and detachment through CollectionView empty Views
  and their descendants, preserving initialization and cleanup across remounts.
* Preserve rendered row contents and nested Regions when membership/order updates
  retain existing child Views. Sorting and filtering still apply; new and replacement
  children render when presented. Source resets still destroy and rebuild rows, even
  when model objects or keys are reused. Retained model/actor contents refresh through
  source subscriptions or explicit application renders.
* Recognize monitored Element roots inside open and closed shadow trees while
  preserving strict containment and configured attachment boundaries.
* Initialize Lit directive connection from attachment notifications. Direct
  adapter use and monitoring-disabled Views now require `notifyAttach(el)` even
  when their element is already connected. Send `notifyDetach(el)` when releasing
  an application-managed connection, including before handing rendered contents
  to another owner. Monitored View construction and Region attachment provide
  these notifications automatically.

#### Documentation

* Clarify provider subscription cleanup matching in the
  [DataApi reference](docs/api/providers/data.md). This is documentation only;
  subscription matching behavior did not change. Independent lifetimes need
  distinct callback/context identities or subscription handles.

### @mnjs/test 0.2.1

* Own each hash-form `scope.reply()` key independently, preserving callback context,
  constants and literal names without deleting later same-function/context replacements.
* Add installed ESM/CommonJS hash overloads with accurate contextual receiver types.
  Single-name calls and non-restoring cleanup remain unchanged. Reply restoration
  is tracked separately in [#3803](https://github.com/marionettejs/marionette/issues/3803)
  and [#3804](https://github.com/marionettejs/marionette/issues/3804).

### v5.0.0

> Native UI lifecycles, explicit ownership, and version-matched tools for application and agent development.

* Release the coordinated `marionette`, `@mnjs/utils`, `@mnjs/radio`,
  `@mnjs/data`, and `@mnjs/adapters` packages at 5.0.0. Core requires neither
  Backbone nor jQuery; existing Backbone applications can use the optional adapters.
  See the [v4 migration guide](docs/guides/migration.md) for package, lifecycle,
  configuration, and import changes.
* Ship installed API and diagnostic references, task-based agent guidance,
  TypeScript declarations, and public-API lint tooling. Documentation lookup uses
  the installed package's contracts and distinguishes v5 from legacy
  `backbone.marionette` applications.
* Document native migrations, application ownership, retained restart, and the
  runnable records example. Optional `@mnjs/data` supplies observation; fetching
  and persistence remain application or provider responsibilities.
* Support packaged consumers on Node 22.22.2+ (22.x) and 24.15.0+ (24.x), with
  Node 26 advisory. Pin source development and release validation to the checked-in
  Node/npm profile, and refresh tooling and consumer dependency locks.

Changes since RC2:

* Honor CollectionView's `RegionClass` constructor option for its empty Region,
  including its precedence over the prototype value, `initialize` overrides,
  and Region recreation.
* Resolve Region UI selectors from per-registration copies of shared maps and
  options objects, preventing one View from changing another View's selectors.
* Keep Regions usable after an allowed missing selector: later explicit operations
  retry the original selector, including ordinary reset and destruction.
* Make View, CollectionView, and Behavior entity-event delegation replace previous
  bindings. Explicit undelegation is no longer required before rebinding changed
  sources or declarations; destruction releases the current bindings.

* Tighten Application cancellation recipes and reference controls for stale async
  results, unsubscribe-before-close ordering, and child startup during a parent
  restart. Already-running children remain available through retained restart.
* Clarify Backbone Collection sorting: standalone sorts must not reuse mutation
  flags, and explicit reorder notifications pass an empty options object. The
  adapter's mutation-update behavior is unchanged.

### v5.0.0-rc.2

> Rebuilt framework documentation, focused agent lookup and automatic listener cleanup.

* Native Marionette destruction now clears incoming event subscriptions after
  final destroy notifications, including native `listenTo` bookkeeping. Remove
  handlers whose only job is `stopListening(source)` when that source is destroyed.
  Application `stop()` retains subscriptions to surviving sources. External data
  and event sources still follow their own destruction contracts.

* Retain the active root and children while `Application.restart()` reruns
  preparation; each restart supersedes older preparation. Change hosts with
  explicit stop/start.
* Simplify Application readiness to one pending preparation. Stop cannot be
  superseded during cleanup; `onStop` may begin a new run after cleanup. Repeated
  start ignores new options; restart retains its host and forwards options.
* Add optional `Application.viewEvents` using ordinary `listenTo` lifetime and
  once-per-selected-View registration.
* Make `Application.stop()` synchronous and remove `prepareStop`. Perform required
  saves or navigation permission before stopping; remove Promise chaining on stop.
* Make `Application.destroy()` and `removeChildApp()` synchronous. Remove
  `prepareDestroy`; complete required asynchronous finalization before destruction.
* Preserve native Error reporting and point coded diagnostics to their public error
  pages, carrying forward the post-RC.1 fixes from [#583](https://github.com/marionettejs/marionette-develop/pull/583).
* Rebuild the consumer docs around class and shared API references, lifecycle,
  application composition, migration, testing and optional integrations. Deliver
  the corpus at usable package-relative paths with executable recipes and declarations.
* Route skills and guides from one task table, with exact symbol lookup, offline
  section search and complete section reads over hash-verified indexes.
* Align all five packages and the agent plugin to rc.2. Candidate certification
  remains separate from consumer stabilization and stable-release usability acceptance.

### v5.0.0-rc.1

> Same runtime, fewer excuses to keep calling the API experimental.

* Provisionally freeze the beta.6 public API for release-candidate evaluation.
  No production runtime behavior changes from beta.6 are included.
* Separate RC artifact certification from stable-release acceptance. Track consumer
  closeout, independent maintenance evaluation, timing/retention, and seven days
  of declared workflow stabilization before the separately authorized stable release.
* Align all five packages, the agent plugin, and installation guidance to rc.1.
  This remains a prerelease; unfinished acceptance evidence is not claimed complete.

### v5.0.0-beta.6

> Stopped means stopped, restarting means restarting, and silent mutations can finally stop pretending nothing happened.

* Begin a new restart cycle for `restart()` requested from `onStart` or a `start`
  listener; preserve compatible restart coalescing during preparation.

* Scope Application `stateEvents` to the active run without replacing state or
  subscriptions on restart. Suppress startup/stopped delivery without replay.
* Keep `isRunning()` true through pending stop permission and descendant stopping;
  deactivate before root teardown or when terminal destruction begins.
* Improve discovery of Application lifetimes and add executable loading
  shell, child readiness, late-save completion, hover, and nested-click examples.
  Clarify adapter-dependent DOM preservation and route agents to canonical guides.
  These are documentation and test changes, not new runtime APIs.

* Remove public `silent` mutation behavior from `@mnjs/data`. Construction remains
  notification-free; subsequent mutations publish their documented events so
  subscribed Views and collection observers remain synchronized.

* Add the installable Marionette agent plugin with bundled skill and documentation
  MCP configuration; pin repository installation to the matching release tag.
* Expand owned-widget, migration-lifetime, and public integration guidance.
* Report native-v5 and browser performance workloads without comparative claims;
  update development dependencies and reduce routine PR package work while
  retaining complete manual release certification.

Breaking beta changes are detailed in [the upgrade guide](docs/guides/migration.md).
Recover with all five beta.5 packages and their matching consumer code and lockfile;
reverting package versions alone does not restore the previous application contract.
Stable publication remains disabled. This prerelease uses npm `latest`; `next`
remains unchanged.

### v5.0.0-beta.5

> An Application can keep its children without keeping yesterday’s living room.

* Separate Application root ownership from its host Region. Stopping an Application
  releases its prepared and displayed roots without clearing another Application's
  replacement in a borrowed Region. Prepare roots with `setView()` and hand them
  to the Region with `showView()`; displaying a View directly through a Region
  does not transfer Application ownership.
* Accept an existing Region in `start({ region })` and `restart({ region })`, so
  retained child Applications can follow recreated parent layouts. Constructor
  Region definitions remain owned; startup Regions are borrowed. Use `restart()`
  when changing the host of an active Application.
* Add `childApps` constructor maps or functions for static, no-argument children.
  Construct and register them once before parent initialization; activation stays
  explicit. Subclass and option declarations replace inherited maps. Use
  `addChildApp()` for dynamic children or constructor arguments.
* Expand executable lifecycle and migration guidance, and direct documentation
  retrieval toward relevant contracts. These changes do not establish measured
  agent-effectiveness or stable-v5 readiness.
* Shard Windows release certification while retaining the complete fixture gate.

### v5.0.0-beta.4

> Events announce. Preparation waits. Apparently those needed separate job descriptions.

* Separate Application preparation from lifecycle notifications. Await
  `prepareStart`, `prepareStop`, and `prepareDestroy`; `onBefore*` hooks and
  `before:*` events are synchronous notifications. Pass `prepareStart`'s resolved
  value unchanged to `onStart` and `start` as the third argument. Migrate async
  `onBefore*` work to the corresponding preparation method.
* Preserve inferred startup result types for optional preparation methods, including
  `undefined` when the method is absent.
* Include referenced consumer resources in documentation exports and keep maintainer
  material out of the packaged consumer documentation.
* Clarify packaged and copied agent-skill helper paths, with executable lookup
  examples checked against the installed documentation.

### v5.0.0-beta.3

> Fewer surprise events and surprise startups, because whitespace is not an API and ownership is not a scheduler.

* Add `Application#setView(view)` and no-argument `showView()` so an Application
  can compose a complete root View tree before handing it to its Region. `getView()`
  returns the prepared View first and the displayed View after handoff.
* Make child Application activation explicit. Registration owns teardown without
  starting children; parent restart does not automatically reactivate registered children.
  Successful stop and destruction drain active descendants through stopped owners,
  and descendant `start()` or `restart()` resolves `false` while an ancestor is
  stopping or terminal.
* Resolve `triggerMethod` lifecycle hooks from instance and prototype methods only;
  constructor-option hooks no longer override or suppress those methods.
* Treat Events and Radio request names as literal strings across registration,
  dispatch, and removal. Replace whitespace-batched operations with separate calls
  or map entries; object-form event dispatch and the shared `eventSplitter` export
  are removed.
* Remove View Region registration/removal lifecycle events. Observe a specific
  Region's destruction lifecycle when teardown notification is required.
* Fix `getOption` so numeric zero and empty-string property keys resolve through
  the normal option-before-instance lookup.
* Clarify selector-backed versus Element-backed Region placeholder identity after
  a parent render, with public regression coverage for replacement and cleanup.
* Improve the typed starter's View ownership and missing-field rendering, and add
  consumer-first migration and native/Backbone routing guidance.
* Add executable Application guidance for explicit effect lifetimes, navigation,
  and latest-request refreshes that preserve active View and row identity.

### v5.0.0-beta.2

> Now with source maps, so “the AI wrote it” is slightly less useful as a debugging strategy.

* Add embedded authored TypeScript source maps to runtime ESM and CommonJS outputs
* Add the optional `marionette/eslint` consumer plugin with the `MN0040` private-member rule
* Ship a generated compact contract reference, troubleshooting recipes, and optional MCP discovery guidance
* Ship a TypeScript starter with version-matched npm dependencies, application agent instructions,
  typecheck, consumer lint, unit tests, Vite, and browser regressions
* Certify portable candidate starters, repeated Vite updates, installed consumer maps,
  ownership boundaries, and browser performance/retention evidence

This candidate changes development support and distribution tooling, not the core
runtime API. Agent-effectiveness benchmarks remain unscored.

### v5.0.0-beta.1

> A little structure for your app, because “the AI seemed confident” is not an architecture.

* Established `@mnjs` as the companion package scope: utils, radio, data, and
  adapters; the core package remains `marionette`
* Added a packaged application starter and beta trial guide, plus release
  authorization restricted to one exact prerelease version

* Added optional `createMarionette()` runtime factories with independent class
  families, mutable adapters, renderer configuration, and Radio channel registries;
  ordinary named imports remain one default runtime built through the same composition
  path
* Made ESM the canonical distribution for new applications while retaining
  CommonJS and both UMD outputs as v5 compatibility distributions; UMD and AMD
  consumers are asked to identify their usage in the public issue tracker before
  the six-month post-5.0.0 distribution review
* Added a neutral DataApi for model identity, reads, serialization, ordered
  model snapshots, entity subscriptions, and structural collection changes
* Renamed the pre-stable `DataApi.items(collection)` method to
  `DataApi.models(collection)` without a compatibility alias
* Renamed the pre-stable serialized collection template property from `items` to
  `models` without a compatibility alias
* Changed `Region#show` and `View#showChildView` to require an explicitly
  constructed View-like instance; template functions, strings, and View-options
  objects no longer allocate a hidden base View
* Split the internal View, Region, and declarative Region builder implementations
  into owner-named modules and removed the obsolete combined source path
* Added explicit `View#renderAttributes()` and `CollectionView#renderAttributes()`
  root-attribute refreshes; the default `DomApi.setAttributes` now removes
  nullish entries while leaving omitted keys untouched
* Added the optional `@mnjs/data` package with observable Model and ordered
  Collection sources plus matching DataApi and StateApi adapters
* Added the optional `@mnjs/adapters` package with explicit Backbone and
  jQuery subpaths and no root barrel; removed the previous core adapter subpaths.
  The Backbone integration configures DataApi and StateApi explicitly while
  preserving native Backbone objects, prototypes, listeners, and event methods;
  its `models()` method returns a copied ordered snapshot rather than exposing
  Backbone's mutable internal collection array
* Changed the default model and collection contract to plain objects and arrays;
  Backbone-specific data and event shapes now remain inside the explicit
  `@mnjs/adapters/backbone` integration
* Removed `children.findByModelCid`; `findByModel` uses the configured DataApi key
* Replaced the alpha concrete `State` with exact state-source composition and an
  independent StateApi observation contract; supplied sources are borrowed,
  `createState(options)` results are owned, and the lazy default is a plain object
* Changed CollectionView structural updates to render in-place updates, recreate
  child Views for immutable same-key replacements, drain reentrant observations,
  recover the latest source after reconciliation hook failures, and move survivor
  nodes without recreating or rerendering unchanged Views
* Changed `viewComparator: false` to disable presentation sorting while
  `sortWithCollection` continues reconciling structural changes to source order;
  use `sortWithCollection: false` to preserve manually managed child order
* Moved the optional jQuery-backed DomApi integration to
  `@mnjs/adapters/dom/jquery`
  operations and opt-in View, CollectionView, and Behavior `$el` compatibility
* Require concrete DOM elements for View and CollectionView `el`; resolve
  selectors and unwrap jQuery collections at the call site
* Removed the undocumented alpha-only `Behavior#setElement`; retarget
  Behaviors through their owning View's `setElement` method
* Fixed CollectionView child identity indexes so prototype-collision cids and
  same-cid impostors cannot corrupt ownership or mutate unowned Views
* Fixed removal-only, unfiltered CollectionView updates with default collection
  ordering or ordering disabled to preserve surviving child DOM, focus, selection,
  media, and custom-element connection state without firing sort or child-render
  lifecycles for unchanged survivors
* Removed the undocumented alpha-only named `Requests` export; request/reply
  methods remain owned by the built-in `Radio` singleton and its channels
* Removed the alpha-only request/reply methods from `Application`, `Behavior`,
  `CollectionView`, `MnObject`, `Region`, and `View`; use `Radio.channel(name)`,
  the top-level `Radio` API, or an owner's `bindRequests`/`radioRequests`
  integration instead
* Fixed selective `unbindRequests` cleanup to preserve a replacement reply
  owned by another object
* Fixed Radio circular dependency with log and debug
* Fixed event interop with Backbone
* Fixed delegated event matching so nested matching ancestors fire once per event
* Fixed callable Behavior `events` and `triggers` to resolve after Behavior
  initialization
* Fixed CollectionView empty Region construction to occur after `initialize`
* Removed the module-global feature registry and the `setEnabled` and `isEnabled`
  exports; configure child event prefixes per View, trigger DOM behavior per
  trigger, and application-owned values through a state source or explicit configuration
* Preserved `emptyView` resolver returns of `undefined`, `null`, or `false` as
  disabled empty-view states
* Changed the base `Region#show`, `Region#empty`, and `Region#reset`
  implementations to no-op once Region destruction begins
* Changed `Region#detachView` once destruction begins to return `undefined`
  without transferring the current View out of Region-owned teardown
* Changed destroyed `View#render` and `CollectionView#render` calls to return the
  instance without resolving templates or running the render lifecycle
* Changed base `View#setElement` and `CollectionView#setElement` calls once
  destruction begins to return the instance without changing its element
* Changed base `CollectionView#addChildView` calls once destruction begins to
  return the supplied View without inspecting or managing it
* Changed base `View#delegateEntityEvents` and
  `CollectionView#delegateEntityEvents` calls once destruction begins to return
  the instance without resolving host or Behavior maps or binding subscriptions
* Changed direct `Behavior#delegateEntityEvents` calls once the owning View's
  destruction begins to return the Behavior without resolving maps or binding
  subscriptions
* Changed base `View#bindUIElements`, `CollectionView#bindUIElements`, and
  direct `Behavior#bindUIElements` calls once the owning View's destruction
  begins to return the receiver without resolving or binding UI
* Changed `View#hasRegion` to check own registered Regions without rendering or
  changing View lifecycle state
* Changed `View#getRegions` to return a safe Region snapshot without rendering;
  `View#emptyRegions` remains a render-triggering mutator
* Changed `View#getRegion` to return an own registered Region without rendering;
  child View operations now render before dispatching Region lookup overrides
* Added `Region#getOwner` and `Region#getName` as pure queries over the existing
  registered View relationship
* Changed Region registration to treat the existing owner/name relationship as
  an idempotent no-op and reject conflicting ownership or names with stable
  diagnostic code `MN0030`
* Changed named View Region operations to require string names and reject
  empty names with diagnostic code `MN0032`
* Changed Application lifecycle operations to return `Promise<boolean>`, added
  `stop`, `restart`, and `isRunning`, and made later incompatible operations
  cancel stale lifecycle success without rejecting ordinary cleanup races;
  readiness hooks receive an operation context with a cooperative abort signal
* Added explicit named child Application ownership, pure owner-side child
  queries, and deterministic owner-driven child destruction; parent references
  remain private lifecycle state rather than public upward lookup
* Changed owned child Applications to start and stop sequentially with their
  owner while conflicting direct child operations cancel owner completion
* Changed Application root View teardown to empty only its current View on stop,
  destroy constructed Regions, and preserve borrowed host Regions
* Removed target-first common-method exports from the package root, including
  their generic plain-object adapter; use the corresponding method on each
  Marionette instance
* Trust declared argument shapes for option keys, callbacks, bindings, View and
  Behavior configuration, and adapter methods; retire their custom shape errors
  and type private immediate-child propagation as an array
* Removed the historically documented `Radio.log` and `Radio.debugLog`
  replacement hooks; the built-in Radio now owns one diagnostic and tuning
  output path
* Internalized the Radio Channel constructor and registry; obtain channels
  through `Radio.channel(name)`
* Changed borrowed top-level Radio methods to dispatch through the imported
  singleton instead of accepting an alternate receiver and registry

### v5.0.0-alpha.1

* Removed dependencies

## For previous iterations
[backbone.marionette Changelog](https://github.com/marionettejs/backbone.marionette/blob/a8ca523cfd1ffb8dc4a2095c34d590aa7701110a/changelog.md)

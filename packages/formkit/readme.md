# @mnjs/formkit

Build validated forms in Marionette with FormKit inputs and schema. A Marionette
View owns the form and its Core nodes, so replacing a Region also cleans up the
form. No Vue or React runtime is required.

## Install

`@mnjs/formkit` targets Marionette 5.2.0 and FormKit 2.10.0.

```sh
npm install @mnjs/formkit marionette@^5.2.0
```

Start with the [FormKit authoring guide](./guide.md) for runnable examples.
It ships as `node_modules/@mnjs/formkit/guide.md`. See [Scope](#scope) for
the supported feature set.

## Compose a form with Views and Regions

Use `attachFormKit` when the screen should own the form layout. An ordinary
Marionette View provides the form element and decides which child Views to show.
FormKit keeps their values and validation in a single Core tree.

```js
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

const ProfileView = View.extend({
  tagName: 'form',
  template: () => '<div class="email"></div><section class="questions"></section><button type="submit">Save</button>',
  regions: { email: '.email', questions: '.questions' },
  events: { submit: 'save' },
  initialize({ values, onSubmit, formOptions }) {
    this.form = attachFormKit(this, { ...formOptions, values, onSubmit });
  },
  onRender() {
    this.showChildView('email', this.form.field({
      name: 'email',
      label: 'Email',
      type: 'email',
      validation: 'required|email',
    }));
  },
  save(event) {
    return this.form.submit(event);
  },
});
const profile = new ProfileView({
  values: { email: '' },
  onSubmit: saveProfile,
});
const region = new Region({ el: 'main' });
region.show(profile);
```

The consumer supplies `saveProfile`. The owning View emits
`form:change(values, state, info)` and `form:state(state)`. Use `onFormChange` and
`onFormState` hooks, ordinary listeners, or the parent's `childViewEvents` to
respond. `setValues(patch, { notify: false })` suppresses the change event, not
state notifications.

Use `profile.form.setValues()` to update values without rebuilding the form,
or `profile.form.reset()` to restore its initial values. Use a field View's
`updateField()` to change its options in place. Emptying a Region
destroys the current child by Marionette's normal lifecycle. Calling `render()`
again on the form View replaces its Region children;
recreating fields in `onRender` can reinitialize their values and discard edits.
Use the value and field update methods above for ordinary edits. Rendering an existing schema fragment
again retains its hosted Views; use `updateData()` to change its data. For schema
fragments within a form,
show the View returned by `form.schema(fragment)` in an ordinary Region.

In an attached form's schema fragment, `$values` reads the whole form and
`$value` reads the group or row that owns the fragment. Both follow committed
edits on the shared FormKit node tree. Hosted Views retain unchanged plain
data in `props` and `bind`, comparing nested plain object and array contents
rather than their identities. Model, Collection and other opaque instances
compare by identity; the View is responsible for observing their internal
changes. A reevaluated explicit component key also compares by identity.
Keep opaque props, such as callbacks and Dates, stable across unrelated edits.
A freshly allocated opaque value counts as a changed prop. If nested reference
identity across independently bound plain data matters, pass a single aggregate.
Changed props can rebuild a hosted View and its child fields.
Pass only the data the View needs to preserve its local state when unrelated
fields change. For a View with a `questions` Region:

```js
const clinical = profile.form.group('clinical');
profile.showChildView('questions', clinical.schema([
  { $el: 'p', children: '$value.status' },
  { $formkit: 'text', name: 'reason', if: '$values.channel == "phone"' },
]));
```

Use `data` and `updateData()` for other inputs to the fragment, not to copy
values from other fields.

For example, `profile.getChildView('email').updateField({ disabled: true })`
changes that field without recreating it or resetting its value. Omitted options
stay as they are. A supplied `attrs` or `classes` map replaces declared HTML
attributes or section classes without clearing entries added by plugins.
`config` updates just the supplied keys. Use `disabled: false` to enable the
input and `errors: []` to clear declared errors. Show a new field View to change
its identity, type, default value, or setup hooks.

Configured DOM operations, component factories, and synchronous lifecycle and
observer callbacks must return normally. An exception aborts the operation;
remaining cleanup after a throwing disposer and continued use of partial instances
are unsupported. Initial schema acquisition releases already acquired resources
when an authoring error prevents the renderer or field owner from being returned.
This requires normally returning cleanup callbacks and does not make dynamic
updates transactional. Ordinary View destruction releases owned resources when
its cleanup callbacks return normally.

## Form layout and actions

The ordinary form View owns its template, Regions, attributes and actions.
Use a native submit button in that template or a FormKit `submit` field in
a schema fragment, and delegate the form's submit event to `form.submit(event)`.
Ordinary submissions suppress duplicate attempts while edits, validation, or an
asynchronous `onSubmit` are pending. Set `formProps.submitBehavior: 'live'` to allow
intentional concurrent submissions.
Add `{ $cmp: 'FormKitMessages' }` to a schema fragment for form-level messages.
Replace or empty a Region to replace its contents; use `updateData()` on a
schema fragment or `updateField()` on a field View for in-place updates.

`getValues()` returns a snapshot of the shared Core form. Use
`setErrors()` for server-side errors. FormKit owns validation, and field
message visibility controls when errors are rendered.

FormKit-owned DOM sections can expose their element through the field's
`node.context.refs`. A resolved `ref` attribute takes precedence over automatic
capture, even when its value is `null` or `undefined`. Changing or removing a
callback releases it with `null`; removing the key restores automatic capture
if the section is still mounted. A layout may include `meta: { section: 'name' }`,
but standalone schemas do not create a public `data.refs` store.
If a ref callback inserts its own sibling DOM, remove that DOM when the
callback receives `null`. The renderer only removes content it owns.

Field declarations accept both `onUpdateModelValue` and `'onUpdate:modelValue'`,
including a callback without an explicit `value` or `modelValue`. Both callbacks
follow queued model-update behavior for direct Core writes and external value
updates. Registration does not replay construction values. These callbacks are
not user-only events.
For external state synchronization, `setValues(patch, { notify: false })` suppresses
`form:change`; it does not suppress field model callbacks. The form event retains
its `(wholeValues, state, { source })` arguments. Await `node.settled` after an
input operation to await Core settlement; that promise does not certify that all
asynchronous validation or queued callbacks have finished.

Ordinary inputs default to showing validation on blur; checkboxes default to
dirty. Fields and inherited configuration can choose a different visibility.
When a field stops declaring an override, it resumes inherited configuration
unless a plugin or runtime change has since taken ownership.

## Observe captured commits and wait for pending edits

The opt-in commit channel reports contributing descendant Core input commits,
including no-op commits with `changed: false`. It does not emit group/list/form
aggregate duplicates or an initial replay:

```js
const stop = editor.observeFieldCommits(fact => {
  console.log(fact.path, fact.previous, fact.value, fact.changed, fact.source);
});
try {
  await editor.whenPendingEditsSettled({ signal });
  editor.setValues(incomingValues, { notify: false });
} finally {
  stop();
}
```

Here `editor` is the object returned by `attachFormKit`; the application supplies
`signal` and `incomingValues`. Register before input you intend to observe. Values, previous data
and relative paths are captured at each actual commit, then delivered in order in
a microtask. Later writes cannot replace an earlier fact with a newer live value.
The Core `node` is an identity handle; `generation` is an opaque token for the
current tracked attachment. Retained list owners keep that token through reorders;
removal/replacement retires it and cancels queued facts. Do not treat array indices
as row identity or compare generations across a fully disposed tracking session.

This first channel classifies explicit `setValues` and declaration operations as
`programmatic`, reset as `reset`, and other origins as `unknown`. It does not claim
user provenance, including for synthetic input or forwarded label activation.
A custom legacy `form:change` source label is not proof of user origin. The fact
channel is not user-only; the application must choose how unknown origins are
handled. The package does not subscribe to an external store.

The fence waits for contributing Core nodes and live input producers registered to
the constructing form, including ignored inputs with `parent: null`, their
scheduled Core input timers and
synchronous queued fact delivery, including synchronous reentrant edits. It observes
actual timer assignments and commit dispatch entry in the pinned FormKit Core graph (currently 2.10.0), rather
than estimating completion from delay props or root settlement. Changing a delay
inside an input listener, or calming a node with an immediate input, cannot hide a
previous timer. A dispatch captures its pending generation before any public commit
middleware runs and retires only that generation afterward. Normal middleware may
prepend, append, or schedule input before or after next; newly scheduled work remains
pending. Core timers are neither cancelled nor replaced. Completed,
synchronous and destroyed inputs add no historical delay to a later fence. Removing
a still-live constructor-owned node from Core ancestry does not end its ownership;
its outstanding work continues to delay the constructor's fence until it completes
or the node is destroyed.

Native adapter nodes install this integration during Core creation, before library
features can cache their methods. A fresh library-created node inheriting the
owner plugin is also registered when its library hook runs before those features.
Ignored nodes participate in completion only; they do not produce value-contributing
field facts. The owner releases each registration at node destruction.
Already-created producers and fresh explicit definitions whose features ran before
the inherited plugin remain unsupported: their scheduling history is unknown. The
fence rejects unsupported producers that are visible through construction ownership
or contributing Core ancestry. An already-created detached node that only receives
the plugin late has established neither; it is outside this fence, not implicitly
observed or rejected. Attaching such a
foreign producer, or replacing input/add/calm, the commit dispatcher, or the timer context,
cannot establish that scheduling history; the fence rejects with TypeError instead
of guessing. Such nodes can still use their existing Core operations and commit
observation. This deliberately couples the fence to the pinned Core implementation;
future Core upgrades must verify its scheduling and synchronous commit paths.

Apply an incoming patch synchronously after awaiting the fence. This is an
observation barrier, not a write lock or incoming-wins policy: future edits can start
after it resolves, and it never reapplies a patch already overwritten by older local
commits. It does not wait for asynchronous validation, callback-returned promises or
unrelated future work. Errors from arbitrary Core middleware/listeners retain Core's
normal reporting; this is not a transaction or error-recovery wrapper. The whole-value
`form:change` arguments and `notify: false` behavior are unchanged.

Fact envelopes, paths and plain objects/arrays are frozen. Supported built-in data
(Date, RegExp, Map, Set and buffers/views) is detached and copied per recipient;
recipients must treat their data as readonly. Repeated references, view offsets and
shared backing buffers are preserved within each snapshot, with no shared mutable
copy between recipients. File/Blob values retain immutable
file-data handles; custom expando properties are outside that data contract.
Callable or opaque objects cannot be captured. Initial unsupported captures throw
from registration; later capture failures end the affected subscriptions and reject
current fences. A new fence can settle after valid values replace a rejected
snapshot. Observer callbacks must return normally. A synchronous callback
exception aborts delivery; continuing that observation session is unsupported.
Errors from a retired observation session do not reject a new session's fence.
Core constructor initialization (before its public `isCreated` flag becomes true)
is labeled programmatic, including new fields rendered inside opaque component
children. Later direct Core writes remain unknown unless an explicit adapter
operation establishes their origin. Core commits are not rolled back. Queued errors retain normal asynchronous
reporting.

The disposer is idempotent. Form destruction cancels queued delivery and rejects
waiting fences with `AbortError`. Aborting a fence rejects only that wait with the
signal's reason. It does not unsubscribe commit observers or cancel Core input.
Core scheduling tracking is installed per node by default; it adds no timer, delay
sampling, snapshot or queued fact. Completion ownership adds one live-node Set
entry per registered producer; active completion/settled subscriptions are installed
only while observation or a fence is active and released afterward. Fact
subscribers and fence waiters remain opt-in. A fence-only
wait observes settlement without cloning values. These methods are intended for applications that synchronize with an external
store and do not affect the default submit flow.

## Reuse projection lifecycle without a state-library dependency

For a complete working example with an application store, keyed rows, pending edits and teardown, see [Synchronize a form with an application store](guide.md#synchronize-a-form-with-an-application-store).

```js
const projection = editor.createValueProjection({
  read: () => applicationValues(),
  onError: reportError,
});
// Invoke from the application's existing store/selector notifications.
void projection.request();
// At an explicit application boundary, request/join a current projection.
await projection.flush();
projection.dispose();
```

`createValueProjection` is an optional method on the attached form. Requests coalesce,
wait for the existing pending-edit fence, then read current values and apply the
existing `setValues` operation with `notify:false` (recursive merge by default).
This suppresses `form:change` for the projected write, not field callbacks or
programmatic commit facts. The controller does not subscribe to a store, dispatch
application commands, infer acceptance, flush application debounce queues or make
schema/structure changes transactional. Replacement is opt-in as documented below.

`flush()` uses the fence before applying values, not after. If edits or fact
delivery triggered by the write must settle before the next operation, await a
separate `whenPendingEditsSettled()` afterward. Neither fence waits for
asynchronous validation or application debounce queues. Keep pending application
intent explicit in `read` and handle validation readiness separately.

In `onSubmit(values)`, the callback argument can predate an application-managed
projection. If you await that projection and any needed post-write edit fence
inside the callback, read current form values with `editor.getValues()` afterward
instead of reusing the callback argument.

Every operation returns a promise. Without `onError`, callers must handle rejection.
An explicit `onError` reports once per failed/coalesced operation and owns notification
for fire-and-forget requests. Awaiting the operation still rejects with the original
error when the reporter returns normally. A later request/flush retries after a
transient failure rather than retaining a permanent error latch. An independently
throwing field observer aborts its delivery; this value controller neither hides
that error nor silently resubscribes it.

The controller retires on owner destruction or explicit dispose. Pending and later
requests reject with AbortError, and no late value write occurs. With `onError`,
fire-and-forget cancellation is handled even for requests made after disposal;
retired owners do not invoke the reporter. Awaited operations still reject.
Reentrant requests
reread before applying stale data. It adds no default subscription or projection to
a form that never creates it.

## Read form state

For practical recipes on validation versus payload, error summaries and UI tests, see [the FormKit guide](guide.md#validate-fields-project-the-submission-payload).

`getFormState()` returns `{ submitted, submitting, valid, errors }`. `valid` means
Core's blocking ledger is empty; `errors` contains form-level error messages.
Field errors remain on their Core nodes. This snapshot does not wait for pending
input, asynchronous validation, or submission. Use `form:state` on the owning
View to observe changes. `setErrors()` replaces errors from the form's Core
set-errors source while preserving declaration and plugin error sources. Calling
`setErrors([], {})` clears that source, including errors queued for unmounted
fields. Reset also clears queued field errors.

## Own groups and repeated rows

`form.group(name, { owner, defaultValue, ignore, preserve })` creates a Core group.
`form.list(name, { owner, defaultValue, preserve })` creates a Core list. Both
return scopes with `node`, `group`, `list`, `field` and `schema`. By default they
live with their parent scope; an optional live View `owner` releases that scope
when destroyed. All owners must use the form's Marionette runtime and DOM provider.

A list's `row(owner, key, { defaultValue, index, preserve })` creates a group owned
by a child View. The key defaults to `owner.model`, including an object model;
otherwise supply an explicit stable key. Keys must be unique within the list.
Destroying the row View releases its fields and Core group.

```js
const list = profile.form.list('contacts');
// Inside a CollectionView child View's initialize hook:
this.row = list.row(this); // defaults to this.model
// Inside its onRender hook:
this.showChildView('email', this.row.field({ name: 'email', type: 'email' }));
// After creating the CollectionView, before showing it:
list.follow(collectionView);
```

`follow(collectionView)` uses the source collection's DataApi order for the Core
payload, independent of presentation sorting/filtering. It listens to
source collection notifications and `render:children`, retaining surviving row
nodes and pending edits during reorders even with `sortWithCollection: false`.
It does not create row Views or reconcile business identity. One live
CollectionView can be followed per list. The CollectionView owns its child Views;
normal destruction removes rows. Remove manually declared rows before projecting
an empty list. Reordering Core indices is separate from changing row keys.
The CollectionView's configured Data adapter must provide `models(collection)` in
source order and `observeCollection(collection, callback)` returning a working
cleanup callback. A synchronous setup failure aborts `follow()`; retrying that
partially initialized list is not a supported recovery path.

## Type values and extension points

```ts
import { View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

interface Profile { email: string; subscribed: boolean }
const owner = new View({ tagName: 'form' });
const form = attachFormKit<Profile>(owner, {
  values: { email: '', subscribed: false },
});
form.setValues({ email: 'paul@example.test' });
const email: string = form.getValues().email;
owner.destroy();
```

The value generic describes the consumer's value shape; it does not derive a
runtime validator. `FieldSpec` declares native props and accepts plugin props as
`unknown`. Config, plugins, schemas and nodes reuse FormKit's public types.
Strict ESM `.mts` and CommonJS `.cts` consumers check the packed declarations.

## Schemas and component factories

Treat schemas, component libraries and configuration as trusted application code.
Schema expressions can call functions you expose. Pass untrusted strings as data.

Root tokens resolve declared data, context, and enclosing loop or slot aliases.
Inherited `Object.prototype` names such as `$constructor` and `$toString` are not
implicit tokens. Explicitly supplied names and object methods, including
`$record.describe()` and `$label.toUpperCase()`, retain their receivers.

Native `$formkit` schema declarations retain a numeric `0` name as the key `'0'`.
An explicit `$cmp: 'FormKit'` follows Vue FormKit 2.10.0's component defaults:
numeric `0` is anonymous. Use the string `'0'` to name that component consistently.

Using `ProfileView` and the Region from the first example, register the component
factory when creating the form:

```js
const schemaProfile = new ProfileView({
  onSubmit: saveProfile,
  formOptions: {
    components: {
      Notice({ host, props }) {
        const notice = document.createElement('output');
        host.append(notice);
        notice.textContent = props.text;
        return { update(next) { notice.textContent = next.text; } };
      },
    },
  },
});
region.show(schemaProfile);
const fragment = schemaProfile.form.schema([
  { $el: 'h2', children: '$heading' },
  { $formkit: 'text', name: 'title', label: 'Title' },
  { $cmp: 'Notice', props: { text: '$heading' } },
], { data: { heading: 'Edit record' } });
schemaProfile.showChildView('questions', fragment);
fragment.updateData({ heading: 'Updated heading' });
```

Register portable factories in `attachFormKit(owner, { components })`, or
Marionette View classes in a fragment's `{ views }`. Factories receive an owned
`host`, current `props`, Core `context`, nearest `parentNode`, lexical `locals`,
`schemaData`, and `renderChildren`/`renderSlot`. They can return `update`, `refresh`
and `destroy` methods. Dispose any resources the factory creates.

Built-in schema names are `FormKit`, `FormKitSummary`, `FormKitMessages`,
`FormKitIcon`, `FormKitProvider`, `FormKitLazyProvider`, `FormKitSchema` and
`FormKitRoot`. `@mnjs/formkit/components` separately exports the portable
`FormKitSummary`, `FormKitMessages`, `FormKitIcon` and `createFormKitHelpers`.

`createFormKitHelpers({ getNode, getComponents, getPlugins })` returns those three
factories bound to an optional environment. `getNode()` supplies the default Core
node; explicit helper `props.node` takes precedence. `getComponents()` supplies
nested component factories, and `getPlugins()` supplies icon handlers. The direct
helper exports also accept that environment as a second argument. Messages follow
visible Core context messages, summary links navigate to fields, and icons use
configured loaders with a conservative SVG vocabulary. Summaries include visible
validation and error messages, excluding informational UI messages. A submit with
visible errors opens the summary. A submit without errors leaves an unopened
summary hidden; once opened, it continues reflecting visible errors. Use `forceShow`
to show errors without first opening the summary through an invalid attempt.
For a caller-owned async rejection after a valid Save, `FormKitMessages` displays
form-level `setErrors` messages and ordinary fields display their own errors;
`forceShow` also makes those field errors eligible for the summary immediately.
`form.reset()` clears Core messages but does not reset an already-open summary
latch, so later visible errors may appear there without another submit. Replacing
the helper or binding it to a different node resets that latch. These factories do
not provide Vue/React injection or framework slots.

Without inherited provider options, a schema's `FormKitLazyProvider` loads its
`config`. It reports configuration failures through
`provider:error(error, application)` on the owning View, and successful loader
startup emits `provider:ready(application)`. Ordinary View listeners and
`onProviderError` / `onProviderReady` hooks can observe those events. Changing the
standalone loader's `config` reloads configuration for subsequent
descendants while retaining existing fields. When enclosing provider options are
available, LazyProvider uses them and ignores its own `config`;
there is no redundant loader startup. For `FormKitProvider`, put `locale` inside
its configuration options: `props: { config: { locale: 'es' } }`. Within that
options object, an explicit `config.locale` takes precedence over `locale`.

## Load configuration with an Application

Use ordinary Application preparation and a form View; the helpers do not replace
Application hooks. Import a bundled configuration module directly:

```js
import { Application } from 'marionette';
import { formOptionsForScope, prepareFormKitScope } from '@mnjs/formkit';
import config from './formkit.config.mjs';

const Editor = Application.extend({
  prepareStart(_options, context) {
    return prepareFormKitScope({ config }, context);
  },
  onStart(_application, _options, scope) {
    this.showView(new ProfileView({
      values: { email: '' },
      onSubmit: saveProfile,
      formOptions: formOptionsForScope(scope),
    }));
  },
});
```

The `ProfileView` above accepts the prepared `formOptions`.
`prepareFormKitScope({ config, defaultConfig }, { signal })` accepts
an options object or configuration factory. Cancellation prevents obsolete preparation
from creating the form. `formOptionsForScope(scope, localOptions)` borrows the
scope's root configuration, combines plugins, and applies local form options.
An explicit local `config.locale` wins over local `locale`, which wins over the
scope default. Stop/start normally to change a Region's Document or ShadowRoot,
and pass that root through `domRoot` when attaching the new form.

### Upgrading from 0.1.0

Version 0.2.0 removes `configFile` from Application scope settings and
`FormKitLazyProvider`. Import the configuration in your application and pass
it as `config` (or `props: { config }` in a schema). To load it on demand, use
a literal import in your application, for example
`const { default: config } = await import('./formkit.config.mjs');`.
The package entry point stays `@mnjs/formkit`.

## Form options

`attachFormKit(view, options)` accepts:

- `values`, `formProps`, `onSubmit`, `onSubmitRaw`, `onSubmitInvalid` for initial
  values and stock submit phases. The native View owns its form element, template,
  Regions and submit event. An existing View element id is also used by the Core
  form; a conflicting non-empty `formProps.id` is rejected. When the element has
  no id, it receives the configured or generated Core form id.
- `inputs`, `plugins`, `rules`, `locales`, `messages`, `locale`, `config`, `classes`,
  `theme`, `icons`, `iconLoader`, `iconLoaderUrl` for FormKit configuration.
- `components` for portable schema factories; `data` for expressions in direct
  fields' named schema children. Fragment data is supplied to `scope.schema`.
- `slots` advertises root slot names to Core plugins; it does not insert content
  into the native form View. Put layout in its template/Regions, and authored
  schema slots in the schema fragment or field's named `children`.
- `runtime` for an isolated Marionette runtime, `domRoot` for a Document or
  ShadowRoot, and `defaultConfig: false` for an explicitly supplied raw pipeline.

The default pipeline installs stock inputs, bindings, validation, i18n and theme
support. `defaultConfig(options)` prepares that configuration for reuse, including
when it passes between the package's ESM and CommonJS entries in the same JavaScript
realm. Raw pipelines must supply their own form definition, library, bindings and
context. With `defaultConfig: false`, `FormKitIcon` needs an explicit loader or a
configured theme handler; it does not add its own fallback pipeline.
The `bindings` export supplies the portable Core context for an explicit raw
pipeline; ordinary forms already install it. No browser framework runtime is
required.

## Build and test from source

After installing the root lint tooling and isolated package's locked dependencies:

```sh
npm --prefix packages/formkit run check
npm --prefix packages/formkit run coverage
```

`check` runs bindings reproduction, package lint, build, Vitest, declaration
consumers and packed consumer checks. `build` emits ESM/CJS bundles and copies the
existing authored `types/` contracts into the two declaration scopes. FormKit
does not use the coordinated packages' implementation-derived generator.
The packed check extracts a new tarball and reuses installed dependencies; the
separate clean-consumer CI checks install from npm with scripts disabled. Neither
establishes registry publication.

`coverage` reports execution across the complete package-owned runtime graph.
The current package check verifies that every active module is represented and
every module with executable lines has executed lines;
it does not enforce a percentage threshold. Module execution alone does
not prove meaningful behavior coverage. Review `coverage/coverage-summary.json`
and `coverage/lcov.info` for gaps, with `coverage/graph-result.json` recording the
module-execution check. The root library's separate coverage gate does not include
this package. Browser checks separately exercise packed consumers against
released peers.

## Scope

The package entries are `src/index.mjs` and `src/components.mjs`. The rest of
`src/` is organized by responsibility:

- `forms/`: Marionette View and Region composition, the shared FormKit session, and field rendering.
  The View owns placement and teardown; the session builds one Core tree and coordinates edits, values and submission.
- `schema/`: projecting and interpreting FormKit schemas, sections, slots and component libraries.
- `state/`: form values, edit completion, commits and projections.
- `helpers/`: application startup helpers and the reusable messages, summary and icon components.
- `runtime/`: upstream FormKit bindings, configuration and provider scope.
- `utils/`: low-level DOM and property operations shared between modules.

Installed bundles contain that runtime and do not import repository paths.
Standard FormKit inputs and portable factories are included; no licensed Pro
source or key is shipped.
Consumers can supply separately installed licensed plugins under their own
configuration. The packed stock suite covers Chromium, Firefox and WebKit.
The package does not claim exhaustive Vue/React compatibility, all Pro modes,
assistive-technology coverage, or identical layout and performance.
The session syntax-plan cache currently covers stock field sections. Wider reuse
in root slots, named slots and layouts remains experimental pending latency and
heap measurements.

The declarations remain hand-maintained. Strict ESM/CJS consumer and anti-any
checks sample public contracts; they do not prove every runtime signature matches
the declaration surface. Full implementation-derived declaration verification
and the remaining runtime formatting are separate work.

## Configured DOM ownership

`attachFormKit` captures the owning View's `Dom` provider at setup. Library-owned
HTML elements, normalized attributes, placement, replacement and removal
use that provider and receiver through direct fields, schema scopes, slots,
Provider/LazyProvider and helpers. Configure the default runtime with `setDomApi`
before creating forms. For an isolated runtime, configure its `View` with
`runtime.View.setDomApi(provider)` and pass `{ runtime }` to `attachFormKit`.
The form, its group and row owners, and its registered schema Views must share
that runtime's View DOM provider. An outer hosting Region can use its own
placement provider. Standalone helpers capture the configured default `View.Dom`
when created. Foreign component factories own their renderers.

Required element operations are `createElement`, `setAttributes`,
`moveEl`, `appendContents`, `replaceEl`, `detachEl` and `detachContents`. A missing
method fails normally; provider errors are not retried through a native provider.
Namespace creation and text/comment operations use owner-document primitives where
the DomApi interface has no equivalent. FormKit retains normalized live property,
listener and focus behavior rather than treating these as plain attributes.

Layouts and authored schema slots reject `innerHTML`, including bound values.
Use `innerHTML` only for trusted markup in a dedicated definition section without
managed children, such as a built-in icon. The captured provider's `setUnsafeHtml`
writes
it without renderer dispatch or sanitization. Do not mix it with ordinary
children; keep ordinary text as text. The separate
`FormKitIcon` helper still sanitizes SVG.

The package requires Marionette `^5.2.0`, which provides
`DomApi.setUnsafeHtml`. Raw sections cannot render with a provider that omits
that method; there is no native fallback.

The package lock pins the test graph to published Marionette, Radio and Utils
5.2.0. Cross-browser focus and input checks exercise the default DOM provider;
custom providers must preserve the DOM operations and lifecycle described above.

## Replace supplied value branches explicitly

`setValues(patch)` keeps its recursive merge default. With `{merge:false}`, each
supplied top-level value replaces that branch; top-level branches absent from the
patch are unchanged. Unknown old keys inside a replaced branch are removed. Active
registered fields omitted within retained records receive empty values (undefined for inputs,
empty containers for groups/lists), so Core's normal hydration cannot retain their
old answers. Registered fields remain represented in Core values; this does not
promise deleting their declarations or producing an identical copy of store state.
The input patch is detached and never mutated.

The fenced `createValueProjection` accepts the same `merge:false` policy. Keep the
application's schema/record structure and public Core indices in order before
projecting values. The option does not reconcile schema declarations or infer
business-row identity; normal Core list synchronization remains in force. Emptying
a manually declared list requires removing its row declarations before projection.
It does not cancel pending input or create a transaction. Await the existing fence
before a direct incoming patch; the controller does that for its own operations.
Unawaited writes retain Core's existing pending-input behavior. Programmatic field
facts and notify:false remain unchanged, and reset retains construction defaults.

### Expressions inside schema value arrays

In schema field props, DOM attributes, and component props, ordinary arrays
are literal. Plain objects still resolve expression properties, but arrays
inside those objects are literal too. Prefix the property that owns the
array with `__deep__` to resolve expressions throughout its nested arrays and
plain objects. The prefix is removed from the output property name:

```js
const schema = [{
  $formkit: 'select',
  name: 'fruit',
  '__deep__options': [{ value: 'apple', label: '$appleLabel' }],
}];
```

Thus `options: ['$5', '$10']` is a literal array. A `__raw__` property
remains literal even within a deep value, and explicit properties override
the same normalized property from `bind`. Schema children and loop
declarations are not attribute value arrays. Use `__deep__` on the
expression-bearing property within a conditional bag; as in the pinned
FormKit 2.10.0, a prefix on the outer conditional property does not propagate
deep mode through the selected branch.

### Scoped component slots

A schema component can declare named outlets with `$cmp` and `slots`.
Ordinary `children` are the default content. A non-null authored `slots.default`
overrides that content; a null or undefined entry falls back. Outlets do not
create DOM or Core nodes until the factory renders them.

```js
const schema = [{
  $cmp: 'Panel',
  children: ['Default body'],
  slots: { heading: [{ $el: 'h2', children: '$title' }] },
}];

const components = {
  Panel({ host, renderChildren, renderSlot }) {
    const heading = renderSlot('heading', host, null, { title: 'Welcome' });
    renderChildren(); // still renders the resolved default and returns a disposer
    return {
      update(props) {
        heading?.update({ title: props.title ?? 'Welcome' });
      },
    };
  },
};
```

`renderSlot` returns undefined when there is no matching content. Each call
owns its own outlet. `update(data)` replaces that outlet's local data: explicit
slot data takes precedence over enclosing loop variables and outer schema data.
An omitted key restores the outer binding. Leave normal outlet cleanup to the
renderer, which releases each outlet when its owning component is destroyed.
Use the disposer from `renderChildren()` or `renderSlot(...).destroy()` when
you need to close an outlet earlier. If a component's `destroy(removeDom)` hook
also closes an outlet, call the outlet disposer without arguments: the hook's
flag describes the component's own DOM, not where a nested outlet renders.
Pass `false` to an outlet disposer only when intentionally retaining its DOM.

The legacy FormKit named `children` bag remains supported. On built-in FormKit inputs,
authored entries override matching section names; a section the input never
requests stays unmounted. Existing explicit `props.slots` on the
`FormKitSchema` wrapper take precedence over authored named entries there.

Named content on a `FormKitSchema` wrapper keeps its authoring scope; it does
not receive loop locals from the wrapper's inner schema. For fields whose
factory explicitly mounts an authored outlet, replacing the entire schema
may replace those fields. Their Core registration order is not guaranteed
to match the DOM order of eagerly projected siblings. An empty or null-only
slot map does not change the existing layout path.

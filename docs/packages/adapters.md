# @mnjs/adapters

Optional integrations for existing data sources and DOM libraries. Import the subpath you use; the package has no root export. Imports do not configure Marionette or load other adapters. Adapters supports Marionette `^5.0.1`, not only an identical version. Install a compatible core and only the peers needed by your integration; see [package installation](../quick-start.md#install-matching-packages).

| Subpath | Default export | Peer used by the application |
| --- | --- | --- |
| `@mnjs/adapters/skeletor` | `SkeletorApi` | Skeletor `4.0.3`, with its bundled types. |
| `@mnjs/adapters/backbone` | `BackboneApi` | Backbone `^1.3.1`; TypeScript also needs `@types/backbone` `^1.4.23`. |
| `@mnjs/adapters/xstate` | `createXStateActorApi` | XState v5 actors; the integration is tested with `5.33.2`. It uses structural actor interfaces and does not import XState. |
| `@mnjs/adapters/dom/jquery` | `JQueryDomApi` | jQuery `^4.0.0`; TypeScript also needs `@types/jquery` `^4.0.1`. |
| `@mnjs/adapters/dom/morphdom` | `MorphdomDomApi` | Morphdom `^2.7.8`. |
| `@mnjs/adapters/dom/lit-html` | `LitDomApi` | Lit HTML `^3.3.3`. |

Each subpath has ESM, CommonJS, and TypeScript entrypoints. These adapters implement the existing [data/state](../api/providers/data.md) or [DOM](../api/providers/dom.md) contracts. Configure them before constructing consumers. [Runtime configuration](../api/runtime.md) explains application-wide, subclass, and isolated scopes. The examples use subclasses to make the affected classes explicit.

Data and state configuration are independent. Choosing a data adapter does not require changing state, Radio, or DOM providers. See [observable data and API access](../integrations/setup.md#observable-data-and-api-access) when selecting a data solution.

## Backbone

`BackboneApi` implements both DataApi and StateApi without modifying Backbone sources or prototypes. Configure a CollectionView and its child View class when both consume Backbone data. Configure StateApi separately for owners whose state uses Backbone.

Backbone 1.3.1 is the runtime minimum: collection observation reads the added and removed model arrays from the `update` event's `options.changes` payload. Backbone 1.2.3 emits `update` without that payload and cannot supply this contract. The Backbone data adapter does not require jQuery; the jQuery DOM adapter has its own peer requirement.

```js
import Backbone from 'backbone';
import BackboneApi from '@mnjs/adapters/backbone';
import { View } from 'marionette';

const LabelView = View.extend({
  template: ({ label }) => label,
  modelEvents: { 'change:label': 'render' }
});
LabelView.setDataApi(BackboneApi);
const model = new Backbone.Model({ label: 'Inbox' });
const view = new LabelView({ model }).render();
model.set('label', 'Archive');
```

| Method | Contract |
| --- | --- |
| `key(model)` | Returns `model.cid`, preserving each model's identity independently of its server ID. |
| `get(model, name)` / `has(model, name)` | Read/check own attributes. `get` returns `undefined` when absent; `has` includes attributes whose value is `undefined`. |
| `serialize(model)` | Returns the current `model.attributes` object, without copying it. |
| `models(collection)` | Returns a shallow copy of the ordered `collection.models` array. |
| `subscribe(source, nameOrMap, callback?, context?)` | Uses native Backbone events and preserves their names, payload arguments, and callback context. Returns idempotent cleanup using Backbone's `off` matching. |
| `observeCollection(collection, notify, context?)` | Translates native collection events into the structural changes below. Returns an idempotent disposer. |
| `disposeOwned(source)` | Does nothing to the source itself. Owner subscriptions have already been released by StateApi cleanup. |

For event maps, use Backbone's map form with the context as the following argument. Registrations sharing the same source, event, callback and context are removed together. Use a fresh callback wrapper or distinct owner contexts for independent lifetimes; the [subscription cleanup example and omitted-context boundary](../api/providers/data.md#subscription-cleanup) also apply to BackboneApi. `observeCollection` already creates separate internal callbacks for each observer. Standalone subscriptions do not add framework ownership; call the returned disposer when finished.

A standalone `sort` reports `reorder`, retaining surviving child Views and DOM. `update` reports added/removed models; removals destroy those children. Merges retain the model and do not request a child rerender through collection observation—use the child's model events. `reset` reports `reset` and rebuilds children. The adapter treats sort events with truthy `add`, `remove`, or `merge` options as mutation-related and suppresses them. It relies on the `update` emitted by ordinary non-silent additions, removals and merges; reorder-only `set()` and explicit `sort()` do not provide that update.

**Reorder-only limitation:** `collection.set([second, first])` can reorder existing Model instances without adding, removing, or merging any models. Backbone then emits `sort` with its default mutation options but no `update`, so the adapter leaves the CollectionView in its previous order. This replacement occurs with `add` and `remove` enabled when comparator sorting is inactive: no comparator, `sort: false`, or a supplied `at` option. In particular, `at` does not prevent full order replacement under those conditions; it is not a reliable way to move an existing model to a position. Attribute objects normally count as merges and produce an `update`; with `merge: false`, they can also take the reorder-only path.

After a known reorder-only operation, use `collection.trigger('sort', collection, {})` to notify observing CollectionViews of the already-established order. For example, follow `collection.set([second, first])` with that notification when replacing the order of an unsorted collection. The notification does not sort or mutate the collection itself; with default CollectionView ordering (`sortWithCollection: true`), consumers reconcile the current order while retaining surviving child Views. Pass the explicit empty options object; do not reuse the `set()` mutation options. Do not add this notification after every `set()`, since ordinary additions, removals and merges already reconcile through `update`.

For an explicit comparator sort, call `collection.sort()` without forwarding truthy `add`, `remove`, or `merge` flags. Passing those flags suppresses that standalone sort notification too.

Multiple consumers can share a source. Destroying one consumer removes its subscriptions and children while survivors continue receiving updates. Even factory-owned Backbone state is not destroyed by this adapter: source-wide `off()`, `stopListening()`, and persistence-capable `Model.destroy()` are not called.

## XState actors

`createXStateActorApi(options?)` returns a DataApi/StateApi for actors with synchronous snapshots containing an object `context`.

| Option | Contract |
| --- | --- |
| `snapshotEvent` | Optional nonempty event name mapped to `actor.subscribe`. This name is reserved within that adapter. Other event names use `actor.on` and observe emitted events, not events sent to the actor. |
| `select(snapshot)` | Required for collection use; returns ordered, distinct, non-null child actor references from a parent snapshot. Omit for model/state-only use. |

```js
import { assign, createActor, createMachine } from 'xstate';
import createXStateActorApi from '@mnjs/adapters/xstate';
import { View } from 'marionette';

const actor = createActor(createMachine({
  context: { label: 'Inbox' },
  on: { rename: { actions: assign({ label: ({ event }) => event.label }) } }
})).start();
const ActorApi = createXStateActorApi({ snapshotEvent: 'actor:snapshot' });
const ActorView = View.extend({
  template: ({ label }) => label,
  modelEvents: { 'actor:snapshot': 'render' }
});
ActorView.setDataApi(ActorApi);
const view = new ActorView({ model: actor }).render();
actor.send({ type: 'rename', label: 'Archive' });
```

`key(actor)` returns the actor reference. `get` and `has` read own context properties; `serialize` returns the current context object without copying. An already-started actor does not replay its current snapshot when subscribed; initial rendering reads `getSnapshot()` directly. Missing synchronous snapshots or non-object contexts raise `TypeError`.

`subscribe(actor, eventName, callback, context?)` delivers the native snapshot or emitted-event payload, with the supplied callback context, and returns an idempotent unsubscribe function. Configure the reserved snapshot name when `modelEvents` or `stateEvents` should observe state changes.

With `select`, the returned adapter also supplies `models(parentActor)` and `observeCollection(parentActor, notify, context?)`. Replace the selected array when membership or order changes. Reusing its identity skips comparison; a fresh array requires a scan, but identical members/order produce no notification. Reorder retains child Views and DOM; removal destroys the removed child. Child context changes belong to child subscriptions. Respawning an actor with the same `id` creates a new model identity.

Observers are independent. Releasing one removes only its subscription. Supplied data and state actors are borrowed and remain active after consumer destruction. An actor returned by `createState()` is owned: subscriptions are released first, then `disposeOwned(actor)` calls `actor.stop()`. The application must stop borrowed actors when their own lifetime ends.

### Update a selected actor value

Use a focused update instead of rendering a parent View on every snapshot. This keeps the existing DOM and Region children in place.

```js
import { assign, createActor, createMachine } from 'xstate';
import createXStateActorApi from '@mnjs/adapters/xstate';
import { View } from 'marionette';

const actor = createActor(createMachine({
  context: { amount: 10 },
  initial: 'ready',
  states: {
    ready: { on: { submit: 'submitting' } },
    submitting: { on: { finish: 'ready' } }
  },
  on: { amount: { actions: assign({ amount: ({ event }) => event.amount }) } }
})).start();

const ActorApi = createXStateActorApi({ snapshotEvent: 'actor:snapshot' });
const CheckoutView = View.extend({
  template: () => '<button>Pay</button>',
  ui: { pay: 'button' },
  stateEvents: { 'actor:snapshot': 'syncSubmitting' },
  onRender() {
    this.submitting = undefined;
    this.syncSubmitting(this.getState().getSnapshot());
  },
  syncSubmitting(snapshot) {
    const submitting = snapshot.matches('submitting');
    if (!this.isRendered() || Object.is(submitting, this.submitting)) return;
    this.submitting = submitting;
    this.getUI('pay')[0].disabled = submitting;
  }
});
CheckoutView.setStateApi(ActorApi);
actor.send({ type: 'submit' });
const view = new CheckoutView({ state: actor }).render();
```

An already-started actor does not replay its state to new subscribers. Read its current snapshot in `onRender` and reset the cached selection there because a new template creates a new button. Compare selected values with `Object.is`; a selector that allocates a fresh object or array needs an appropriate equality comparison.

Here the supplied actor is borrowed: destroying the View releases its subscription, not the actor. Factory-owned state is stopped as described above. At the end of the application's actor lifetime, call `actor.stop()`.

`stateEvents` observes one state source. To combine values from several actors, subscribe to each once in `initialize` and unsubscribe in `onDestroy`. Use one update function that reads all current snapshots, and call it from `onRender` too. Keep the `isRendered()` guard, equality check and targeted update in that function. The adapter's collection `select` option is unrelated.

## DOM contents

Lit and Morphdom update contents synchronously and preserve the View's root element. They do not change template evaluation; [Renderer](../api/providers/dom.md#renderer) produces the value that `setContents` receives. Root attributes remain under View control; use `renderAttributes()` to refresh them.

Parent rendering still destroys its Region children before updating contents. Keep Region placeholders empty in templates so only the Region manages their children. Configure a content adapter before the first render, and do not switch content adapters or independently replace their managed contents afterward.

```js
import { View } from 'marionette';
import { html } from 'lit-html';
import LitDomApi from '@mnjs/adapters/dom/lit-html';
import MorphdomDomApi from '@mnjs/adapters/dom/morphdom';

const LitMessage = View.extend({
  template: ({ message }) => html`<p>${message}</p>`,
  templateContext() { return { message: this.message }; }
});
LitMessage.setDomApi(LitDomApi);
const MorphMessage = View.extend({
  template: () => '<p id="message">Hello</p>'
});
MorphMessage.setDomApi(MorphdomDomApi);
const lit = new LitMessage();
lit.message = 'Hello';
lit.render();
const morph = new MorphMessage().render();
```

### Morphdom

`MorphdomDomApi` supplies `setContents(el, html)` for an HTML string, `null`, or `undefined`; nullish values clear the contents. An empty root receives the HTML directly. Existing contents are reconciled with Morphdom's `childrenOnly` behavior and normal matching rules, including element IDs. Matching elements can survive repeated renders; the root always remains. Use trusted HTML or an application template system that handles untrusted values safely.

### Lit HTML

`LitDomApi` supplies `setContents(el, value)`, `detachContents(el)`, `notifyAttach(el)`, and `notifyDetach(el)`. Templates can return Lit values such as `html` results. The first explicit render replaces existing contents; it does not hydrate them. Subsequent renders update the same marked range.

`detachContents(el)` disconnects directives and clears the element. The next render creates a fresh range using the element’s existing attachment state. Use `notifyDetach(el)` to disconnect directives while keeping the contents for reattachment.

The notification methods determine directive connection state, including before the first content render. Unnotified contents start disconnected even when their element is already in the document. Monitored View construction and Region attachment supply these notifications; keep `monitorViewEvents` enabled on the View and its ancestors. When calling the adapter directly, disabling monitoring, or removing its handlers, the application must call `notifyAttach(el)` to connect contents and `notifyDetach(el)` when releasing them. Overrides of lifecycle methods must preserve parent behavior.

With attachment monitoring enabled, this also covers Element roots adopted or
Region-mounted inside open or closed shadow trees. An already-connected adopted
Element starts attached; a fresh detached View connects when its Region mounts it
in a connected tree. Detach/re-show disconnects/reconnects directives, and successful
destruction disconnects their subscriptions. Directives rendered in a detached
shadow host stay disconnected until their managed View hierarchy is mounted through
a monitored Marionette owner. Inserting the host directly through external DOM
APIs does not generate lifecycle notifications. Ordinary containment,
selector lookup, and event delegation retain their [DOM provider boundaries](../api/providers/dom.md#domapi).

With monitoring enabled on the View and its ancestors, detach and successful destruction disconnect directive resources in both light DOM and shadow trees. Destruction can also release resources from a failed explicit render; failed construction does not roll back initialization. Release the previous View owner before adopting its element in another View. Lit event handlers use Lit's element receiver; use a closure when a handler needs View or application state.

When handing already-rendered contents to a new View or provider, the previous
owner or notifier must release its connection first. For an application-managed
connection, call `LitDomApi.notifyDetach(el)` before the handoff. Monitored adoption
then reconnects those contents only if the new View is attached. Adopting a root
that the new attachment policy excludes does not disconnect a part left connected
by the previous notifier. External DOM insertion alone does not connect directives;
use a monitored owner or supply the matching notifications explicitly.

## jQuery

`JQueryDomApi` overlays these DOM operations; it does not create `$el` or change View ownership. `getUI(name)` returns a jQuery collection under this adapter. If the application needs `$el`, initialize it with `$(this.el)`; the root is fixed for the View's lifetime.

| Method | Contract |
| --- | --- |
| `findEl(el, selector)` | Returns a jQuery collection of descendants. Supports `Element` or `Document` roots. |
| `detachEl(el)` | Detaches the element while retaining jQuery data and listeners. |
| `setContents(el, html)` | Uses jQuery `.html()`; a nullish value clears contents. |
| `appendContents(el, contents)` | Appends accepted jQuery HTML/node/collection content to an Element or DocumentFragment. |
| `detachContents(el)` | Detaches children while retaining their jQuery data and listeners; keeps the root. |

```js
import { View } from 'marionette';
import $ from 'jquery';
import JQueryDomApi from '@mnjs/adapters/dom/jquery';

const Controls = View.extend({
  template: () => '<button>Open</button>',
  ui: { open: 'button' }
});
Controls.setDomApi(JQueryDomApi);
const view = new Controls().render();
const button = view.getUI('open');
button.attr('aria-label', 'Open details');
```

To combine jQuery query/attachment operations with Lit or Morphdom contents, call `setDomApi` with jQuery first and the content adapter second. Setters overlay supplied methods; the last supplied implementation wins. Other DOM operations retain their configured defaults.

## TypeScript

The default exports carry their provider method types. XState additionally exports `XStateActorEventOptions` and `XStateActorApiOptions<ParentSnapshot, Actor>`; adding a typed selector exposes the collection methods in the factory result. Actor/source lifetimes still require runtime ownership decisions.

```ts
import BackboneApi from '@mnjs/adapters/backbone';
import createXStateActorApi, { type XStateActorEventOptions } from '@mnjs/adapters/xstate';
import JQueryDomApi from '@mnjs/adapters/dom/jquery';
import { View } from 'marionette';

const LabelView = View.extend();
LabelView.setDataApi(BackboneApi);
const options: XStateActorEventOptions = { snapshotEvent: 'actor:snapshot' };
const actorApi = createXStateActorApi(options);
const root = document.createElement('div');
root.innerHTML = '<button>Open</button>';
const buttons: JQuery<HTMLButtonElement> = JQueryDomApi.findEl<HTMLButtonElement>(root, 'button');
void actorApi;
```

## Use the Router Catalog with HTML

The Router Catalog and [routing guide](../guides/routing.md) use `@mnjs/html`
and `@mnjs/html/marionette`. Router works with other renderers too.
When adapting an older Lit-based Catalog, replace `lit-html` with `@mnjs/html`
and `@mnjs/adapters/dom/lit-html` with `@mnjs/html/marionette`. Keep the function
templates and View event bindings. No Router runtime change is needed.

## Skeletor

`SkeletorApi` implements DataApi and StateApi for `@converse/skeletor` **4.0.3**.
Install that optional peer alongside compatible Marionette and adapters packages.
The adapter imports only Skeletor types; it adds no Skeletor or Backbone runtime
imports. Configure both the CollectionView and its child View before construction,
or configure an isolated runtime as in this complete rendered example:

```js
import { Collection, Model } from '@converse/skeletor';
import SkeletorApi from '@mnjs/adapters/skeletor';
import { createMarionette } from 'marionette';

class Task extends Model {
  get computed() {
    return { label: { deps: ['title'], fn: model => `${model.get('title')}!` } };
  }
}
const runtime = createMarionette();
runtime.setDataApi(SkeletorApi);
// Set this independently when state also uses Skeletor.
runtime.setStateApi(SkeletorApi);
const TaskView = runtime.View.extend({
  template: ({ label }) => label,
  modelEvents: { change: 'render' }
});
const model = new Task({ id: 1, title: 'Inbox' });
const collection = new Collection([model]);
const view = new runtime.CollectionView({ collection, childView: TaskView }).render();
model.attrs.title = 'Archive';
```

| Method | Contract |
| --- | --- |
| `key(model)` | Uses `cid`, independent of persisted ID. |
| `has(model, name)` | Checks own attributes or own declared computed keys, including keys valued `null` or `undefined`. This is key presence, unlike Skeletor's non-nullish `Model.has()`. |
| `get(model, name)` | Reads own declared computed values through `Model.get()`, otherwise own attributes directly. Computed keys take precedence on collisions. Missing or inherited keys return `undefined`. |
| `serialize(model)` | Returns a fresh, shallow plain snapshot containing enumerable own attributes and declared computed keys. Computed keys take precedence. Keys valued `null` or `undefined` remain present. Destructuring, spread, `Object.keys`, and key-presence checks work on this template snapshot. |
| `models(collection)` | Copies the ordered model array, retaining model identity. |
| `subscribe(source, nameOrMap, callback?, context?)` | Preserves native event names, arguments, event maps and callback contexts; returns idempotent native `off` cleanup. |
| `observeCollection(collection, notify, context?)` | Reconciles native non-silent collection operations once, retaining surviving children. Returns idempotent cleanup. |
| `disposeOwned(source)` | Leaves the source intact after owner subscriptions are released. |

Serialization is for templates, including `View.serializeModel()` and the
`models` entries from `View.serializeCollection()`. It does not modify attributes,
`attrs`, `toJSON()`, or persistence. A snapshot does not update after it is returned;
render again for fresh data. Nested attribute objects retain their identity.
Skeletor's `attrs` itself does not enumerate computed keys, so returning that proxy
would not provide these template semantics. JSON stringification still follows
JavaScript rules and omits keys valued `undefined`. The adapter reads the
computed definitions once per serialization, whether supplied as a getter or
a JavaScript method.

A standalone `sort()` reports `reorder` when observed membership is unchanged.
Mutation-related `sort` reports an `update` immediately, including reorder-only
`set([existingModels...])` when Skeletor emits no `update`. A matching native
`update` is consumed unless intervening callbacks changed the source again.
Membership changes compare observed snapshots, not native event payloads.
A stale outer membership event after a nested mutation does not replay that
delta. Updates reapply CollectionView's ordering and filtering. With
`sortWithCollection: false`, source order is ignored; an explicit `viewComparator`
and filters still apply. Merges retain the same models and child Views; their
configured model events still own row rendering. `reset` rebuilds children.

Silent operations do not notify collection observers. An explicit
`collectionView.render()` still reads the live collection and rebuilds its
children at that moment; it does not advance the adapter's observation snapshot.
Do not rely on mixing silent mutation plus manual render with later observed
mutations in the same View lifetime. Use non-silent mutations for automatic
updates. After a silent mutation, use `collection.trigger('update', collection)`
instead of rendering manually to reconcile an already observed View. If you have
already rendered manually, continue to render explicitly or recreate the
CollectionView to establish a fresh observation baseline before resuming
automatic updates.

Use the map context as the following argument, as with native Skeletor events.
Native `off` matching removes registrations sharing the same source, event,
callback and context together. Use a fresh callback wrapper or distinct owner
contexts for independent lifetimes; the [subscription cleanup boundary](../api/providers/data.md#subscription-cleanup)
also applies here. Collection observers create their own callback functions.

Destroying Views or owned state releases adapter-managed subscriptions only.
Caller-owned listeners and sources survive; the adapter never calls model
`destroy()`, source-wide `off()`, or `stopListening()`. Fetching, saving, flushing,
and awaiting `hydrated` belong to the application. To render asynchronous
hydration, attach a View with `modelEvents: { change: 'render' }` before completion;
the later native changes update it normally.

The adapter has ESM and CommonJS entrypoints and declares Node
`^22.22.2 || >=24.15.0` for its package. Skeletor 4.0.3 independently requires
Node `>=22.13.0` for its Node entrypoint; that lower floor does not extend
the adapter's supported range. Skeletor's ES module build supports native
`require('@converse/skeletor')`, which the adapter's CommonJS fixture uses.
Verification covers local rendering and application-owned persistence, not remote
servers, account integration, or a general performance improvement.

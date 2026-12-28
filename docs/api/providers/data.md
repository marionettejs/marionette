# Data and state providers

[API index](../../api.md) · [Runtime configuration](../runtime.md) · [State ownership](../shared/state.md)

DataApi lets Views read and observe supplied data. StateApi lets an owner observe and dispose its own state. Configure them separately: a View's `model`/`collection` and an owner's state may use different sources. Neither contract supplies API requests or persistence. For an optional implementation, see the [`@mnjs/data` providers](../../packages/data.md#providers) and [setup guide](../../integrations/setup.md).

## DataApi

`setDataApi(mixin)` overlays the provider on View and CollectionView at the selected [configuration scope](../runtime.md#choose-a-configuration-scope). Behavior entity bindings use their host's DataApi. A CollectionView's children use their own class configuration; configuring the parent alone does not configure its children.

| Method | Contract | Built-in default |
| --- | --- | --- |
| `key(model) → key` | Stable, non-null unique identity within the observed collection. See [identity](#collection-identity-and-observation). | Returns the model itself. Plain object identity is its key. |
| `get(model, attribute) → value` | Read an attribute used by filtering/comparison and other consumers. | Own-property lookup; missing returns `undefined`. Nullish model is invalid for this method. |
| `has(model, attribute) → boolean` | Test attribute presence. | Own-property existence, independent of truthiness; nullish returns false. |
| `serialize(model) → data` | Return data for template rendering. It need not be a copy. | Returns the source unchanged. |
| `models(collection) → readonly model[]` | Return the current ordered model snapshot. Keep model identities stable when they represent retained entities. | Returns the supplied array itself; array mutation is not observed. |
| `subscribe(source, name, callback, context?) → cleanup` | Subscribe to one literal source event, preserving callback arguments and supplied context. | Requires compatible `on`/`off`, otherwise throws `MN0037`. |
| `observeCollection(collection, callback, context?) → cleanup` | Observe membership/order/update notifications described below, calling the callback with its context. | Accepts only arrays, returns a no-op cleanup; other sources throw `MN0037`. |

The default supports plain values and static arrays. Explicit entity event maps still need observable sources. The default StateApi does not reuse DataApi's `on`/`off` support automatically.

For either subscription method, scope cleanup to that call's callback/context or subscription handle. Preserve registrations with different callbacks and, when a truthy cleanup context is supplied, different contexts. Do not destroy shared data or use blanket event/source removal such as `off(eventName)` or `off()`. Callback matching can still group duplicate registrations; see the shipped-provider limitation and omitted-context caveat in [subscription cleanup](#subscription-cleanup). An owner may have multiple subscriptions to the same source. DataApi has no disposal method: View destruction releases observation while leaving its model/collection alive.

### Subscription cleanup

The default DataApi, `@mnjs/data` DataApi/StateApi and BackboneApi currently have a matching limitation: `subscribe` uses the source's `on`/`off` methods, and its idempotent cleanup has no unique subscription handle. If two registrations share the same source, event name, callback function and context, disposing either removes both. For providers accepting event maps, this applies to each map entry. This is a limitation to avoid, not a guarantee that one consumer can release another's subscription. See the [Events removal rules](../shared/events.md#subscribe-and-unsubscribe).

Use a fresh callback wrapper for each subscription that needs an independent lifetime, and call its returned disposer when that lifetime ends. Separate truthy context objects also distinguish owners when every registration and cleanup supplies its own context; an omitted or falsy context does not restrict `off` matching. Reusing one wrapper or bound function for both registrations does not give them separate identities.

Here two features request the same summary refresh while keeping their cleanup independent:

```js
import { DataApi, Model } from '@mnjs/data';

const source = new Model();
const summary = {
  titles: [],
  refresh(model) { this.titles.push(model.get('title')); }
};
const stopEditor = DataApi.subscribe(source, 'change', (...args) => summary.refresh(...args));
const stopInspector = DataApi.subscribe(source, 'change', (...args) => summary.refresh(...args));

source.set('title', 'Draft'); // Both subscriptions refresh the summary.
stopEditor();
source.set('title', 'Ready'); // The inspector subscription still refreshes it.
stopInspector();
source.set('title', 'Closed'); // Neither subscription refreshes it.
source.destroy();
```

Ordinary Views or Behaviors sharing a Model use their own instance as context, so sharing the source and a prototype method does not cause this collision. Within one View, CollectionView or Behavior, entity bindings (`modelEvents` or `collectionEvents`) can collide with `stateEvents` when they share the source, event name and callback. Both `undelegateEntityEvents()` and the cleanup performed by `delegateEntityEvents()` can then remove the state binding. Rebinding entity events does not restore that state subscription.

For string-method event maps, use distinct forwarding methods. These methods call the same render operation while remaining different callback functions; assigning two names to the same function would still collide:

```js
import { View } from 'marionette';
import { DataApi, Model, StateApi } from '@mnjs/data';

const Panel = View.extend({
  template: ({ count }) => String(Number(count ?? 0)),
  modelEvents: { change: 'onModelChange' },
  stateEvents: { change: 'onStateChange' },
  onModelChange() { this.render(); },
  onStateChange() { this.render(); }
}).setDataApi(DataApi).setStateApi(StateApi);

const shared = new Model({ count: 0 });
const panel = new Panel({ model: shared, state: shared });
```

This boundary concerns `subscribe`. Native and Backbone `observeCollection` create separate internal callbacks for each observer. Other providers define their own cleanup matching; XState subscriptions use independent unsubscribe handles.

## Collection identity and observation

CollectionView reads a snapshot and subscribes during its first render. The provider must publish notifications **after** the source reflects that change, so `models(collection)` already returns the corresponding order and membership. Subscribe to subsequent changes; do not synchronously emit an initial notification during registration. Use these callback shapes:

| Notification | Required payload and meaning |
| --- | --- |
| Reset | `{ kind: 'reset' }` — destroy all existing children and build from the current snapshot, even when model identities remain. |
| Reorder | `{ kind: 'reorder' }` — source order changed with membership retained. CollectionView follows it according to `sortWithCollection` and its comparator. |
| Update | `{ kind: 'update', added: [...], removed: [...], updated: [{ previous, current }, ...] }` — report additions/removals as actual model values, and updated entries as model pairs with the same stable key. All three arrays are required, even when empty. |

`previous` and `current` identify the models before and after an update under the same stable key. A different model object replaces the child: CollectionView destroys the old child and creates one for the current object. Retaining the same model object preserves its child and rendered contents while sorting and filtering are reapplied. Added/removed entries must correspond to the before/after snapshots. Emit a coherent change for each structural source change; notifications describe completed changes, not commands for Marionette to mutate the collection.

Every model must occur once. Keys must be non-null, unique and unchanged while that model remains observed; CollectionView raises `MN0039` for these key violations. These key checks are not comprehensive validation of malformed notification payloads. Equality follows JavaScript Map/Set semantics, which compares object keys by identity. A domain ID is suitable only if it meets those lifetime constraints. A retained key does not grant a new model object the previous child's identity.

Keep model or actor events separate from collection notifications. A retained object's rendering belongs to the row's configured source subscriptions, such as `modelEvents: { change: 'render' }`, or an explicit application call to `row.render()`. A source event does not by itself mean the collection observer emits an update, sorts, or refilters; call `list.sort()` or `list.filter()` when presentation needs recomputing. See [`@mnjs/data` providers](../../packages/data.md#providers) for that package's collection event translation and the [CollectionView reference](../collection-view.md) for display/lifetime operations.

A custom provider may use stable opaque references, such as entity IDs, and read their current attributes from an immutable store. Keeping those references stable allows existing Views to react through source events; retaining a View does not itself preserve its input nodes or drafts. DOM retention depends on that View's renderer and update strategy.

## Read an immutable store by ID

A ticket's status can change while someone types a note. Give the View a stable
ticket ID as its `model`. This class-scoped DataApi reads the latest snapshot
and translates a replaced ticket into a `change` event for that ID. The store
keeps a fixed set of IDs and reuses unchanged records.

```js
import { Region, View } from 'marionette';
import { html } from '@mnjs/html';
import HtmlDomApi from '@mnjs/html/marionette';

let tickets = { a: { status: 'Open' }, b: { status: 'Open' } };
const listeners = new Set();

function publish(next) {
  const previous = tickets;
  tickets = next;
  for (const notify of listeners) notify(next, previous);
}

const Ticket = View.extend({
  modelEvents: { change: 'render' },
  template: ({ status }) => html`
    <span>${status}</span>
    <label>Note <input></label>
  `,
}).setDomApi(HtmlDomApi).setDataApi({
  serialize(id) { return tickets[id]; },
  subscribe(id, name, callback, context) {
    if (name !== 'change') throw new Error(`Unknown ticket event: ${name}`);
    const notify = (next, previous) => {
      if (next[id] !== previous[id]) callback.call(context, id);
    };
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  },
});

const host = document.body.appendChild(document.createElement('section'));
const region = new Region({ el: host });
const ticket = new Ticket({ model: 'a' });
region.show(ticket);
publish({ ...tickets, a: { status: 'Assigned' } });
// When the editor closes, call region.destroy() to release its subscription.
```

Publishing another ticket leaves this View alone. When ticket A changes,
`@mnjs/html` updates the status in the same template and leaves the unbound
input in place. The draft lives in that input and ends with the View. To
keep a draft across View replacement, [borrow state](../shared/state.md#create-or-supply-state)
from a longer-lived owner and explicitly read and update it.

## StateApi

| Method | Contract |
| --- | --- |
| `subscribe(source, name, callback, context?) → cleanup` | Observe one literal state event. Preserve source callback arguments and context; scope cleanup to its callback/context or subscription handle, without blanket event/source removal. See the [matching limitation](#subscription-cleanup). |
| `disposeOwned(source)` | Optional synchronous disposal for a source returned by `createState`. Called after that owner's state subscriptions are released. |

The default `StateApi.subscribe` always throws `MN0037`; configure a compatible provider before using `stateEvents`. The default has no `disposeOwned`. Plain default state can still be read and changed without declarative observation.

State returned by `createState` is owned; constructor/prototype `state` is borrowed. When you pass a Model as `state`, `getState()` returns that Model without calling `createState`. Reserve the factory for creating a fallback when no state is supplied. Disposal is never called for borrowed state. Unrequested lazy state is not created just to destroy it. Application start/stop/restart retain state, and Marionette gates Application `stateEvents` by activity; the provider does not implement that gate. Other state owners observe throughout their live lifetime. See the shared [state reference](../shared/state.md) for owner methods and lifecycle.

Do not use `disposeOwned` to issue server deletion or dispose resources owned elsewhere. It is a local ownership boundary. It is not awaited. DataApi and StateApi can share subscription code while retaining different disposal responsibilities.

## TypeScript

Import `DataApiContract<Model, Collection, Attribute>` and `StateApiContract<Source>` from `marionette`. Data parameters default to `never`; StateApi's standalone source parameter defaults to `unknown`, while configured class state slots are opaque. Specify concrete source types on a provider you author. `subscribe` and `observeCollection` must return cleanup functions; `models` must return an array.

The public `observeCollection` callback parameter is currently typed `unknown`; the notification shapes above are a runtime contract, not an exported core change union. The optional [`@mnjs/data` package](../../packages/data.md#typescript) exports its own `CollectionChange` type. A provider's declaration alone does not validate notification consistency.

Class setters accept concrete partial providers without inferring a universal model/state type for every consumer. Keep direct adapter values typed and validate them through the intended View/CollectionView/state owners. Registering a provider does not change source ownership, add transport, or install it on other independently configured classes.

# @mnjs/formkit

Build validated forms in Marionette with FormKit inputs and schema. A Marionette
View owns the form and its Core nodes, so replacing a Region also cleans up the
form. No Vue or React runtime is required.

This 0.1.0 candidate targets Marionette 5.2.0 and FormKit 2.10.0. It is not
published to npm. Start with the [FormKit authoring guide](https://github.com/marionettejs/marionette/blob/9bf01714a069c535fb5fd760a7028ba36cf13f4a/packages/formkit/guide.md) for runnable examples, or see [Scope](#scope) for the supported feature set.

## Compose a form with Views and Regions

Use `attachFormKit` when the screen should own the form layout. An ordinary
Marionette View provides the form element and decides which child Views to show.
FormKit keeps their values and validation in a single Core tree.

```js
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

const ProfileView = View.extend({
  tagName: 'form',
  template: () => '<div class="email"></div><button type="submit">Save</button>',
  regions: { email: '.email' },
  events: { submit: 'save' },
  initialize({ values, onSubmit }) {
    this.form = attachFormKit(this, { values, onSubmit });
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
it is not how you update existing controls. For schema fragments within a form,
show the View returned by `form.schema(fragment)` in an ordinary Region.

In an attached form's schema fragment, `$values` reads the whole form and
`$value` reads the group or row that owns the fragment. Both follow committed
edits on the shared FormKit node tree. For a View with a `questions` Region:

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

## Form layout and actions

The ordinary form View owns its template, Regions, attributes and actions.
Use a native submit button in that template or a FormKit `submit` field in
a schema fragment, and delegate the form's submit event to `form.submit(event)`.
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
follow the existing queued m…4406 tokens truncated… with the
repository's rules. The complete production graph is owned by `src/`; lint rejects any
production import escaping the package source directory. `coverage` uses the
same package-owned build graph. These focused tests
are not comprehensive behavior or browser certification. See [design notes](https://github.com/marionettejs/marionette/tree/master/packages/formkit)
for source ownership and the remaining integration work.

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

The declarations remain hand-maintained. Strict ESM/CJS consumer and anti-any
checks sample public contracts; they do not prove every runtime signature matches
the declaration surface. Full implementation-derived declaration verification
and the remaining runtime formatting are separate work.

## Configured DOM ownership

`attachFormKit` captures the owning View's `Dom` provider at setup. Library-owned
HTML elements, normalized attributes, buffers, placement, replacement and removal
use that provider and receiver through direct fields, schema scopes, slots,
Provider/LazyProvider and helpers. Configure the default runtime with `setDomApi`
before creating forms. For an isolated runtime, configure its `View` with
`runtime.View.setDomApi(provider)` and pass `{ runtime }` to `attachFormKit`.
The form, its group and row owners, and its registered schema Views must share
that runtime's View DOM provider. An outer hosting Region can use its own
placement provider. Standalone helpers capture the configured default `View.Dom`
when created. Foreign component factories own their renderers.

Required element operations are `createElement`, `createBuffer`, `setAttributes`,
`moveEl`, `appendContents`, `replaceEl`, `detachEl` and `detachContents`. A missing
method fails normally; provider errors are not retried through a native provider.
Namespace creation and text/comment operations use owner-document primitives where
the DomApi interface has no equivalent. FormKit retains normalized live property,
listener and focus behavior rather than treating these as plain attributes.

Use `innerHTML` only for trusted markup in a dedicated section without managed
children, such as a built-in icon. The captured provider's `setUnsafeHtml` writes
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
expression-bearing property within a conditional bag; as in upstream
FormKit 2.9, a prefix on the outer conditional property does not propagate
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

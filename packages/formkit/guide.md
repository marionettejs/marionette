# FormKit for Marionette

Build forms in ordinary Marionette Views using FormKit inputs, validation and schema. A View owns the form; Regions place its field Views and schema fragments. FormKit keeps their values and validation in one tree. You do not need a Vue or React runtime.

These examples use `@mnjs/formkit` with Marionette 5.2.0 and FormKit 2.10.0. In a browser project with a bundler, install the public release:

```sh
npm install @mnjs/formkit marionette@^5.2.0
```

To test an unpublished revision, sign in to GitHub and download the `formkit-public-browser-<head SHA>` artifact from a successful **FormKit package** workflow run for that revision. Extract `mnjs-formkit-<version>.tgz` from the ZIP and run `npm install /path/to/mnjs-formkit-<version>.tgz` from your project. GitHub retains the artifact for 14 days.

## Build a contact preferences form

Use field Views when your UI code decides where controls go. Start with a form View. In `initialize`, give it a FormKit session with `attachFormKit`. In `onRender`, show the fields in named Regions. The View handles the native submit event; FormKit validates and calls `onSubmit` with the values.

To try either example, put `<main id="app"></main>` in the page and run the JavaScript as your browser project's entry module. Run the examples separately.

```js
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

const ContactForm = View.extend({
  tagName: 'form',
  attributes: { novalidate: '' },
  template: () => `
    <div class="email"></div>
    <div class="updates"></div>
    <button type="submit">Save preferences</button>
  `,
  regions: { email: '.email', updates: '.updates' },
  events: { submit: 'save' },

  initialize({ onSubmit }) {
    this.form = attachFormKit(this, {
      values: { email: '', updates: false },
      onSubmit,
    });
  },

  onRender() {
    this.showChildView('email', this.form.field({
      name: 'email',
      type: 'email',
      label: 'Email',
      validation: 'required|email',
    }));
    this.showChildView('updates', this.form.field({
      name: 'updates',
      type: 'checkbox',
      label: 'Send me updates',
    }));
  },

  save(event) {
    return this.form.submit(event);
  },
});

const screen = new Region({ el: '#app' });
screen.show(new ContactForm({
  onSubmit(values) {
    console.info('Saved preferences', values);
  },
}));
```

Try saving with the email blank, then enter `ada@example.test`, check **Send me updates**, and save. The first attempt shows the required error. The second logs `{ email: 'ada@example.test', updates: true }`. In an application, pass your save function instead of the logging callback. The `novalidate` attribute lets FormKit show its own errors rather than the browser's native validation popups.

To update a field without replacing it, use the field View's `updateField`; for example, `screen.currentView.getChildView('email').updateField({ disabled: true })`. Use the form's `setValues()` to change its data, `getValues()` to read a snapshot, and `setErrors()` to show errors returned by your service. When you leave the screen, empty or replace the [Region](https://marionettejs.com/docs/api/region/). Destroying the form View cleans up its FormKit nodes. Rerendering the whole form replaces its child Views; fields recreated in `onRender` can reinitialize their values and discard edits. Use the value and field update methods for ordinary edits.

## Add a conditional schema inside a View

Use a schema fragment when a section's fields and rules are easier to read as data. You can keep the surrounding layout and the other fields in ordinary Views. Here the topic is a field View, and a schema in the details Region adds an appointment note only when it is needed.

```js
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

const appointmentFields = [
  {
    $formkit: 'textarea',
    if: '$values.topic == "appointment"',
    name: 'note',
    label: '$noteLabel',
    validation: 'required',
  },
];

const RequestForm = View.extend({
  tagName: 'form',
  attributes: { novalidate: '' },
  template: () => `
    <div class="topic"></div>
    <div class="details"></div>
    <button type="submit">Send request</button>
  `,
  regions: { topic: '.topic', details: '.details' },
  events: { submit: 'save' },

  initialize({ onSubmit }) {
    this.form = attachFormKit(this, {
      values: { topic: 'general' },
      onSubmit,
    });
    this.details = this.form.group('details');
  },

  onRender() {
    this.showChildView('topic', this.form.field({
      type: 'select',
      name: 'topic',
      label: 'Topic',
      options: { general: 'General question', appointment: 'Appointment' },
    }));
    this.showChildView('details', this.details.schema(appointmentFields, {
      data: { noteLabel: 'What should we know about your appointment?' },
    }));
  },

  save(event) {
    return this.form.submit(event);
  },
});

const screen = new Region({ el: '#app' });
screen.show(new RequestForm({
  onSubmit(values) {
    console.info('Sent request', values);
  },
}));
```

`$values` reads the committed values of the whole form; within this fragment, `$value` reads the details group. The note label comes from the fragment's own `data`, not the form's submitted values. If a parent needs to change the label, call `getChildView('details').updateData({ noteLabel: 'What is the best time?' })` on the form View. The existing note input stays in place.

Saving **General question** logs `{ topic: 'general', details: {} }`. With **Appointment** selected, the note becomes required. Entering `Tuesday morning` logs `{ topic: 'appointment', details: { note: 'Tuesday morning' } }`. Switching back removes the note from this example's submitted values.

Use the [FormKit schema guide](https://formkit.com/essentials/schema) for expressions, conditions and loops; use `scope.schema(...)` for placement in Marionette. In a form View use an outer `<form>` owned by that View, not another form inside a fragment. Inside a fragment, `{ $cmp: 'FormKitMessages' }` renders form-level messages, and a `submit` input can provide the submit button when you want it in the schema rather than the View template.

## Configure a form

Put field settings such as `label`, `validation` and `help` in each field declaration. Pass form-wide settings such as `locale`, `rules` or `plugins` to `attachFormKit`; use `config` for inherited defaults and `formProps` for props on the root form node. The [FormKit configuration guide](https://formkit.com/essentials/configuration) explains which options Core inherits. The adapter manages Core nodes for you; use the form or scope's `node` only when you need a public Core API that the View helpers do not cover.

Named fields and groups share a sibling namespace, and row keys must be unique within their list.

Keep the default stock configuration unless your application already supplies the complete FormKit plugin pipeline. With `defaultConfig: false`, provide the input definitions and the plugins your form requires, including `bindings` for the adapter behavior. For shared defaults across forms, prepare the configuration once at Application startup and reuse it with `formOptionsForScope`.

If your app already uses `@mnjs/html`, call `setDomApi(HtmlDomApi)` once at startup and write these View templates with the `html` tag. No separate View or Region subclass is needed for the default runtime.

| Main import | When to use it |
| --- | --- |
| `attachFormKit(view, options)` | Give one live Marionette form View its fields, values, validation and submit lifecycle. Start here. |
| `prepareFormKitScope(settings)` | Prepare shared FormKit configuration once during Application startup. |
| `formOptionsForScope(scope, options)` | Combine that shared configuration with a particular form's settings before attaching it. |
| `defaultConfig(options)` | Build an explicit stock configuration when you need to compose the FormKit plugin pipeline yourself. |
| `bindings` | Add the Marionette adapter binding plugin to a deliberately raw pipeline. The default setup already includes it. |

The separate `@mnjs/formkit/components` entry exposes portable factories for messages, summaries and icons. You do not need that entry to use the stock schema helpers in a form.

## Define a custom input

Start with `attrs` or `sectionsSchema` if a stock input already does what you need. For a new control, use the upstream `@formkit/inputs` helpers with the matching FormKit version. Keep the form itself in a Marionette View. The definition below uses FormKit's label, help, validation and message sections, and supplies just the input.

```js
import { Region, View } from 'marionette';
import { createSection, useSchema } from '@formkit/inputs';
import { attachFormKit } from '@mnjs/formkit';

const noteInput = {
  type: 'input',
  schema: useSchema(createSection('input', () => ({
    $el: 'input',
    attrs: {
      id: '$id',
      type: 'text',
      name: '$node.name',
      value: '$_value',
      onInput: '$handlers.DOMInput',
      onBlur: '$handlers.blur',
    },
  }))),
};

const NoteForm = View.extend({
  tagName: 'form',
  template: () => '<div class="note"></div><button type="submit">Save</button>',
  regions: { note: '.note' },
  events: { submit: 'save' },

  initialize({ onSubmit }) {
    this.form = attachFormKit(this, { inputs: { customNote: noteInput }, onSubmit });
  },

  onRender() {
    this.showChildView('note', this.form.schema([{
      $formkit: 'customNote',
      name: 'note',
      id: 'form-note',
      label: 'Note',
      help: 'Add context',
      validation: 'required',
    }]));
  },

  save(event) {
    return this.form.submit(event);
  },
});

const screen = new Region({ el: '#app' });
screen.show(new NoteForm({ onSubmit: values => console.info('Saved note', values) }));
```

Put `<main id="app"></main>` on the page and load the example as a JavaScript module. Save with a blank note to see the required message, then try again with a value. To use this definition for a single field, pass `definition: noteInput` to `form.field()` instead of registering an input type.

## Show validation feedback

Use `{ $cmp: 'FormKitMessages' }` in a schema fragment for form-level errors, or `{ $cmp: 'FormKitSummary' }` when readers need a list of fields to fix after submitting. `form.setErrors()` can show errors from the server. Use `props.sectionsSchema` on the schema helper to customize its markup. Slots on a Vue `FormKitMessages` component do not carry over as-is.

## Choose an input

Use the same input type name in `form.field({ type: 'text' })` and a schema field `{ $formkit: 'text' }`. The [FormKit input guide](https://formkit.com/essentials/inputs) explains shared options. The [validation guide](https://formkit.com/essentials/validation) covers rules and message visibility, and the [styling guide](https://formkit.com/essentials/styling) covers classes and themes. Use this guide for the Marionette View and Region code rather than copying Vue or React wrappers.

| Stock input types | Names |
| --- | --- |
| Text and files | `text`, `textarea`, `email`, `password`, `search`, `tel`, `url`, `file` |
| Choice and numeric | `checkbox`, `radio`, `select`, `number`, `range`, `color` |
| Date and time | `date`, `datetime-local`, `time`, `month`, `week` |
| Structure and actions | `form`, `group`, `list`, `meta`, `hidden`, `button`, `submit` |

Use [FormKit groups](https://formkit.com/inputs/group) for object-shaped values and [lists](https://formkit.com/inputs/list) for arrays. When you do not need richer Pro controls, try a stock `select`, `date` or `range` first. Their UI and capabilities differ from the Pro equivalents; verify the value shape before substituting one in an existing form.

Write [`datetime-local`](https://formkit.com/inputs/datetime-local) in a field declaration or schema. The upstream registry calls the definition `datetimeLocal`, but that is not the HTML input type.

The packed preview has representative coverage of stock form submission payloads and teardown on Chromium, Firefox and WebKit. That does not verify the native interaction for every control. This is not certification of every option, browser interaction, plug-in or assistive technology.

## Add a Pro input

[FormKit Pro](https://formkit.com/pro) is installed and configured separately. Pass the upstream plugin in `attachFormKit` options and register the input definitions your app uses. Then show the field in a Region just like a stock field.

```js
import { createProPlugin, dropdown } from '@formkit/pro';
import { attachFormKit } from '@mnjs/formkit';

export function attachStatusForm(view, { proLicenseKey, onSubmit }) {
  return attachFormKit(view, {
    plugins: [createProPlugin(proLicenseKey, { dropdown })],
    onSubmit,
  });
}
```

Call the helper during the form View's setup with your app's license configuration. In `onRender`, show `this.form.field({ type: 'dropdown', name: 'status', options })` in a named Region. Use the same `dropdown` type in a schema fragment. Follow the upstream guide for license setup; the Marionette package ships neither Pro nor a license key.

The earlier FormKit 2.9.0 / Pro 0.131.0 preview had representative licensed checks for `autocomplete`, `colorpicker`, `currency`, `datepicker`, `dropdown`, `mask`, `rating`, `repeater`, `slider`, `taglist`, `toggle`, `togglebuttons`, `transferlist`, and `unit`. The direct Region-owned Dropdown was also checked through update and replacement. Those results are specific to the earlier versions and do not establish the same coverage for FormKit 2.10.0 / Pro 0.134.1.

## Synchronize a form with an application store

The form View owns one FormKit tree. The store owns record identity and values.
Use field commits for outgoing edits and a value projection for incoming state.
For repeatable rows, let a CollectionView own the row Views and call
`list.follow(collectionView)` before showing it.

This example uses a tiny in-memory store to make ordering and ownership
explicit. It batches local store writes briefly; a real application can use
its existing store and queue instead. Here a pending local edit wins over an
incoming value for the same field. Other conflict policies belong in the app.
The store delivers structural changes synchronously before notifying the
projection; its records keep their identity as they move. No extra FormKit
binding or row reconciler is needed.

```js
import { createMarionette } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

// A small application store, not a FormKit binding API.
export function createStore() {
  const rows = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Ben' }];
  const details = { note: 'Call first' };
  const changes = new Set();
  const rowChanges = new Set();
  const emit = () => changes.forEach(callback => callback());
  const subscribe = (listeners, callback) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };
  return {
    rows, details, showNote: true,
    subscribe: callback => subscribe(changes, callback),
    subscribeRows: callback => subscribe(rowChanges, callback),
    update(record, name, value) {
      record[name] = value;
      emit();
    },
    reverse() {
      rows.reverse();
      rowChanges.forEach(callback => callback({ kind: 'reorder' }));
      emit(); // Core row order is now current before value projection.
    },
    setShowNote(show) {
      this.showNote = show;
      emit();
    },
  };
}

export function mountEditor(host, store, onSave, onError = console.error) {
  const runtime = createMarionette();
  const { Region, View, CollectionView } = runtime;
  // Use the store's structural subscription. Real stores provide their own DataApi.
  runtime.setDataApi({
    key: record => record.id,
    observeCollection: (collection, callback, context) =>
      store.subscribeRows(change => callback.call(context, change)),
  });

  const Editor = View.extend({
    tagName: 'form',
    attributes: { novalidate: '' },
    template: () => '<div class="rows"></div><div class="note"></div><button>Save</button>',
    regions: { rows: '.rows', note: '.note' },
    events: { submit: 'save' },

    initialize() {
      this.form = attachFormKit(this, { runtime, onSubmit: onSave });
      this.list = this.form.list('people');
      this.details = this.form.group('details');
      this.records = new Map();
      this.pending = new Map();
      this.stopCommits = this.form.observeFieldCommits(fact => {
        // Unknown is not proof of user origin. This app accepts it for these
        // ordinary inputs and ignores reset, projected writes and no-op commits.
        if (!fact.changed || fact.source !== 'unknown') { return; }
        const record = this.records.get(fact.node.parent);
        if (record) {
          this.pending.set(record, fact.value);
        } else if (fact.node.parent === this.details.node && store.showNote) {
          this.pending.set(store.details, fact.value);
        }
        // Example of an app-owned deferred store write.
        if (this.pending.size && this.timer === undefined) {
          this.timer = setTimeout(() => this.flushEdits(), 20);
        }
      });
      this.projection = this.form.createValueProjection({
        merge: false,
        read: () => {
          this.flushEdits();
          return {
            people: store.rows.map(({ name }) => ({ name })),
            details: store.showNote ? { note: store.details.note } : {},
          };
        },
        onError,
      });
    },

    onRender() {
      const editor = this;
      const Row = View.extend({
        template: () => '<div class="name"></div>',
        regions: { name: '.name' },
        initialize() {
          this.row = editor.list.row(this, this.model.id);
          editor.records.set(this.row.node, this.model);
        },
        onRender() {
          this.showChildView('name', this.row.field({
            name: 'name', label: 'Name', validation: 'required',
            defaultValue: this.model.name,
          }));
        },
        onBeforeDestroy() {
          editor.records.delete(this.row.node);
        },
      });
      const rows = new CollectionView({ collection: store.rows, childView: Row });
      this.list.follow(rows);
      this.showChildView('rows', rows);
      this.syncNote();
      this.stopStore ??= store.subscribe(() => {
        this.syncNote();
        void this.projection.request();
      });
    },

    syncNote() {
      const region = this.getRegion('note');
      if (store.showNote && !region.hasView()) {
        region.show(this.details.field({
          name: 'note', label: 'Note', defaultValue: store.details.note,
        }));
      } else if (!store.showNote && region.hasView()) {
        region.empty();
        // This app discards unsaved edits when the note is hidden.
        this.pending.delete(store.details);
      }
    },

    flushEdits() {
      clearTimeout(this.timer);
      this.timer = undefined;
      const edits = [...this.pending];
      this.pending.clear();
      for (const [record, value] of edits) {
        store.update(record, record === store.details ? 'note' : 'name', value);
      }
    },

    async save(event) {
      event.preventDefault();
      // Wait for Core facts, flush the app queue in read(), then validate and submit.
      try {
        await this.projection.flush();
      } catch {
        // The projection reports failures through onError; disposal cancels it.
        return;
      }
      try {
        await this.form.whenPendingEditsSettled();
        await this.form.submit(event);
      } catch (error) {
        if (error?.name !== 'AbortError') { onError(error); }
      }
    },

    onBeforeDestroy() {
      this.stopStore?.();
      this.stopCommits();
      this.projection.dispose();
      clearTimeout(this.timer);
      this.pending.clear();
    },
  });

  const region = new Region({ el: host });
  region.show(new Editor());
  return region;
}
```

Try it in a browser with an empty `<main id="app"></main>` and the example above
in a module. In that module (or from an app that imports these functions):

```js
const store = createStore();
const editor = mountEditor(document.querySelector('#app'), store, values => {
  console.log('Save', values);
});
store.reverse();
store.update(store.rows[0], 'name', 'Bennett');
store.setShowNote(false);
// When leaving the screen:
editor.destroy();
```

- Never send a positional field path back to the store after a reorder. The
  fact's parent Core node identifies the retained row, even if its index has
  changed. Retire the mapping with the row View.
- Do not project the entire store: the hidden note stays in application state
  but is omitted from the replaced `details` branch. Mount/unmount the field
  before requesting projection; a projection does not change declarations. In
  this example, hiding the note discards its uncommitted local edit; the last
  stored value remains available if the field is shown again. If your app must
  save before hiding, settle Core and drain the app queue before changing
  the structure.
- Projected commits can still reach observers with `source: 'programmatic'`
  despite `notify:false`. Reset also has its own source. Treat `unknown` as
  an app policy, not a claim that the origin was a human.
- Before submit, await the projection (which first settles Core input);
  drain any app-owned deferred queue before reading store values. Validate
  with the normal form submit path. A Core fence does not itself drain an
  application timer or await asynchronous validation.
- On destruction, stop the store subscription, commit observer, projection,
  and any app-owned pending work. The Region and CollectionView own their children.

The executable reference is exercised by the FormKit package tests.

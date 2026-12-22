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

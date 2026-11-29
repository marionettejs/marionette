import { MnObject, View } from 'marionette';
import { createNativeSubmit } from './submit.mjs';

export function createNativeFormAdapter({prepareEngine, connectValues, createFieldNode, createField, createSchemaOwner}) {
  const attached = new WeakSet(), fieldClasses = new WeakMap(), fragmentClasses = new WeakMap();

  return function attachFormKit(view, settings = {}) {
    const {View: RuntimeView, MnObject: RuntimeObject} = settings.runtime ?? {View,MnObject};
    if (!(view instanceof RuntimeView) || view.Dom !== RuntimeView.prototype.Dom || view.Data !== RuntimeView.prototype.Data) {
      throw new TypeError('FormKit needs the same Marionette runtime as its form View');
    }
    if (view.isDestroyed() || attached.has(view) || view.el.tagName !== 'FORM') {
      throw new TypeError('FormKit needs one live form View');
    }
    const engine = new RuntimeObject(), fieldViews = new Map(), structures = new Map();
    const namesByParent = new WeakMap(), stopOwnership = new WeakMap(), closing = new WeakSet();
    Object.assign(engine, {
      Dom: view.Dom, el: view.el,
      claimFieldName(parent,name) {
        let names = namesByParent.get(parent);
        if (!names) {names = new Set();namesByParent.set(parent,names);}
        if (names.has(name)) {throw new TypeError('Unique sibling field names required: ' + name);}
        names.add(name);
        return () => names.delete(name);
      },
    });
    const id = view.el.id;
    if (id && settings.formProps?.id && id !== settings.formProps.id) {
      throw new TypeError('FormKit id must match the form View element');
    }
    const formProps = id ? {...settings.formProps,id} : settings.formProps;
    prepareEngine(engine, {...settings,formProps});
    const lifetime = new AbortController();
    const submit = createNativeSubmit(engine.node,lifetime.signal);
    // The native owner supports stock submit phases, not replacement Core handlers.
    engine.node.context.handlers.submit = submit;
    if (!id) {view.Dom.setAttributes(view.el,{id: engine.node.props.id});}
    attached.add(view);
    const live = parent => {
      if (engine._ending || engine.isDestroyed() || closing.has(parent) || (parent !== engine.node && !structures.has(parent))) {
        throw new Error('Cannot use a released FormKit scope');
      }
    };
    const createStructure = (parent, spec, initial) => {
      live(parent);
      const node = createFieldNode(engine, parent, spec, initial);
      structures.set(node, parent);
      return node;
    };
    const ownedBy = (node, ancestor) => {
      for (let next = node; next; next = structures.get(next)) {
        if (next === ancestor) {return true;}
      }
      return false;
    };
    const release = ancestor => {
      if (closing.has(ancestor)) {return;}
      const nodes = [...structures.keys()].filter(node => ownedBy(node,ancestor));
      // Withdraw all scopes before callbacks; their Core descendants are torn down postorder.
      closing.add(ancestor);
      for (const node of nodes) {closing.add(node);}
      for (const [child, parent] of [...fieldViews]) {
        if (ownedBy(parent,ancestor)) {child.destroy();}
      }
      for (const node of nodes.reverse()) {
        if (structures.delete(node)) {
          stopOwnership.get(node)?.();
          stopOwnership.delete(node);
          node.destroy();
        }
      }
    };
    const validateOwner = owner => {
      if (owner && (!(owner instanceof RuntimeView) || owner.isDestroyed() || owner.Dom !== RuntimeView.prototype.Dom)) {
        throw new TypeError('FormKit group or row owner must be a live View in the form runtime');
      }
    };
    const connectOwner = (node, owner, forget = () => {}) => {
      if (!owner) {return;}
      const onDestroy = () => release(node);
      owner.once('destroy',onDestroy);
      stopOwnership.set(node, () => {
        owner.off('destroy',onDestroy);
        forget();
      });
    };
    const attachedToDom = () => {if (!engine._ending) {engine.trigger('attach');}};
    view.on('attach', attachedToDom);
    if (view.isAttached()) {queueMicrotask(() => {if (view.isAttached()) {attachedToDom();}});}
    const end = () => {engine._ending = true;lifetime.abort();};
    view.once('before:destroy', end);
    view.once('destroy', () => {
      end();
      release(engine.node);
      engine.destroy();
      attached.delete(view);
    });
    const scope = parent => ({
      node: parent,
      group(name, {owner, defaultValue, ignore = false, preserve} = {}) {
        validateOwner(owner);
        const group = createStructure(parent,{name,type: 'group',defaultValue,ignore,preserve},parent.value ?? {});
        connectOwner(group,owner);
        return scope(group);
      },
      list(name, {owner: listOwner, defaultValue: listDefaultValue = [], preserve: listPreserve} = {}) {
        validateOwner(listOwner);
        const list = createStructure(parent,{name,type: 'list',defaultValue: listDefaultValue, preserve: listPreserve},parent.value ?? {});
        connectOwner(list,listOwner);
        const rows = new Map();
        let source;
        const syncOrder = () => {
          if (!source || !structures.has(list) || engine._ending) {return;}
          const byModel = new Map([...rows.values()].map(({owner, node}) => [owner.model, node]));
          let index = 0;
          for (const model of source.Data.models(source.collection)) {
            const row = byModel.get(model);
            if (!row) {continue;}
            if (row.index !== index) {row.index = index;}
            index++;
          }
        };
        return {
          node: list,
          row(owner, key = owner?.model, {defaultValue = {}, index, preserve} = {}) {
            if (!owner) {throw new TypeError('Form rows need a live Marionette child View');}
            validateOwner(owner);
            if (rows.has(key)) {throw new Error('Duplicate form row key');}
            if (key == null) {throw new Error('Form rows need a model or an explicit key');}
            const row = createStructure(list,{type: 'group',defaultValue,index,preserve},{});
            rows.set(key, {owner, node: row});
            connectOwner(row,owner,() => rows.delete(key));
            return scope(row);
          },
          follow(collectionView) {
            live(list);
            if (source || collectionView.isDestroyed()) {
              throw new Error('Form list needs one live CollectionView');
            }
            source = collectionView;
            // Read the source snapshot, not the visible/sorted subset of child Views.
            const detach = () => {
              collectionView.off('render:children', syncOrder);
              collectionView.off('destroy', detach);
              list.off(receipt);
              source = undefined;
            };
            const receipt = list.on('destroying', detach);
            collectionView.on('render:children', syncOrder);
            collectionView.once('destroy', detach);
            if (collectionView.isRendered()) {syncOrder();}
          },
        };
      },
      schema(schema, {data = {}, views = {}} = {}) {
        live(parent);
        let FragmentView = fragmentClasses.get(RuntimeView);
        if (!FragmentView) {
          FragmentView = RuntimeView.extend({
            template() {},
            attachElContent() {this.getOption('renderFragment')(this);},
            updateData(nextData) {this.getOption('applyData')(nextData);return this;},
          }).setRenderer(() => undefined);
          fragmentClasses.set(RuntimeView,FragmentView);
        }
        let outlet = 0, owner;
        const library = Object.fromEntries(Object.entries(views).map(([name, ViewClass]) => [name, ({host, props}) => {
          if ((ViewClass !== RuntimeView && !(ViewClass.prototype instanceof RuntimeView)) || ViewClass.prototype.Dom !== RuntimeView.prototype.Dom) {
            throw new TypeError('Schema View must use the form Marionette runtime');
          }
          const regionName = `schema-view-${++outlet}`;
          const region = child.addRegion(regionName, {el: host});
          region.show(new ViewClass(props));
          return {destroy: () => child.removeRegion(regionName)};
        }]));
        const child = new FragmentView({
          renderFragment(fragmentView) {
            if (owner) {return;}
            live(parent);
            owner = createSchemaOwner(engine, {
              host: fragmentView.el, context: parent.context, parentNode: parent,
              configScope: engine._configScopes.get(parent), domRoot: engine._domRoot,
              props: {schema,data,library},
            });
            if (fragmentView.isDestroyed() || engine._ending) {owner.destroy();}
          },
          applyData(next) {
            if (child.isDestroyed()) {return;}
            live(parent);
            data = next;
            owner?.update({schema,data,library});
          },
        });
        child.on('attach', () => engine.trigger('attach'));
        fieldViews.set(child, parent);
        child.once('before:destroy', () => {fieldViews.delete(child);owner?.destroy();});
        return child;
      },
      field(spec) {
        live(parent);
        let FieldView = fieldClasses.get(RuntimeView);
        if (!FieldView) {
          FieldView = RuntimeView.extend({
            template() {},
            attachElContent() {this.getOption('renderField')(this);},
            updateField(next) {this.getOption('applyField')(next);return this;},
          }).setRenderer(() => undefined);
          fieldClasses.set(RuntimeView,FieldView);
        }
        let field;
        const child = new FieldView({
          renderField(fieldView) {
            if (field) {return;}
            live(parent);
            const node = createFieldNode(engine,parent,spec,parent.value ?? {});
            try {
              field = createField(node,spec,engine,undefined,undefined,undefined,fieldView.el);
            } catch (error) {
              if (node.context) {node.destroy();}
              throw error;
            }
            if (fieldView.isDestroyed() || engine._ending) {field.destroy();}
          },
          applyField(next) {
            if (child.isDestroyed()) {return;}
            live(parent);
            if (spec.name !== next.name || (spec.type ?? 'text') !== (next.type ?? 'text') ||
              Boolean(spec.ignore) !== Boolean(next.ignore) || spec.definition !== next.definition) {
              throw new TypeError('Replace the child View to change a field identity or definition');
            }
            field?.update(next);
            spec = next;
          },
        });
        child.on('attach', () => engine.trigger('fields:attached'));
        fieldViews.set(child, parent);
        child.once('before:destroy', () => {fieldViews.delete(child);field?.destroy();});
        return child;
      },
    });
    return {
      ...scope(engine.node),
      ...connectValues(engine),
      submit,
    };
  }
}

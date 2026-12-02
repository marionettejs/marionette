import { MnObject } from 'marionette';
import { StateApi as defaultState, type StateApiContract as StateApi } from 'marionette';
const { setStateApi } = MnObject;
import { View, DataApi as defaultData, type DataApiContract as DataApi } from 'marionette';
const { setDataApi } = View;
import type { DataApi as NativeData, StateApi as NativeState, Model, Collection } from '@mnjs/data';
import type createActorApi from '@mnjs/adapters/xstate';

const Worker = MnObject.extend({ createState() { return { ready: false }; } });
const source = { label: 'Example' };
const borrowed = new Worker({ state: source });
const borrowedLabel: string = borrowed.getState().label;
const ownedReady: boolean = new Worker().getState().ready;
const nullSource: null = new Worker({ state: null }).getState();
const readyProvider = {
  subscribe(value: { ready: boolean }) { value.ready.valueOf(); return () => {}; },
  disposeOwned(value: { ready: boolean }) { value.ready.valueOf(); }
};
const configured: typeof Worker = Worker.setStateApi(readyProvider);
Worker.setStateApi({ disposeOwned(value: { label: string }) { value.label.toUpperCase(); } });
Worker.setStateApi({ note: 'provider metadata' });
Worker.setStateApi(Object.assign(() => {}, { subscribe: readyProvider.subscribe }));
for (const empty of [undefined, null, false, true, 0, 1, 0n, 1n, '', 'ignored', Symbol()] as const) {
  Worker.setStateApi(empty);
}
Worker.setStateApi();
// @ts-expect-error Registration does not turn a narrow provider into a universal one.
const universal: StateApi<unknown> = readyProvider;
if (borrowed.State.subscribe) {
  // @ts-expect-error A present method still has an opaque source contract.
  borrowed.State.subscribe(borrowed.getState(), 'change', () => {});
}
// @ts-expect-error The same boundary applies to owned state.
new Worker().State.subscribe?.({ ready: false }, 'change', () => {});
// @ts-expect-error Subscriptions must return cleanup functions.
Worker.setStateApi({ subscribe() { return 3; } });
// @ts-expect-error Owned disposal is callable.
Worker.setStateApi({ disposeOwned: true });

const DataClass = { prototype: { Data: defaultData }, setDataApi, label: 'data class' };
const sameDataClass: typeof DataClass = DataClass.setDataApi({ key(value: { id: number }) { return value.id; } });
DataClass.setDataApi({ metadata: true });
DataClass.setDataApi();
for (const empty of [undefined, null, false, true, 0, 1, 0n, 1n, '', 'ignored', Symbol()] as const) {
  DataClass.setDataApi(empty);
}
// @ts-expect-error Ordered snapshots must be arrays.
DataClass.setDataApi({ models() { return 'not an array'; } });
// @ts-expect-error has returns boolean.
DataClass.setDataApi({ has() { return 1; } });
// @ts-expect-error Collection subscriptions return cleanup functions.
DataClass.setDataApi({ observeCollection() { return null; } });

// Concrete optional adapters remain typed independently from registration.
declare const nativeState: typeof NativeState;
declare const nativeData: typeof NativeData;
declare const actor: ReturnType<typeof createActorApi>;
Worker.setStateApi(nativeState);
Worker.setStateApi(actor);
DataClass.setDataApi(nativeData);
DataClass.setDataApi(actor);
setStateApi.call(Worker, nativeState);
setDataApi.call(DataClass, nativeData);
declare const nativeModel: Model<{ name: string }>;
declare const nativeCollection: Collection<typeof nativeModel>;
const models: typeof nativeModel[] = nativeData.models(nativeCollection);
const name: string | undefined = nativeModel.get('name');

// Plain interfaces do not need an index signature for own-property reads.
interface PlainProfile { name: string; enabled: boolean; }
const profile: PlainProfile = { name: 'Ada', enabled: false };
const profileName: unknown = nativeData.get(profile, 'name');
const profileEnabled: boolean = nativeData.has(profile, 'enabled');
declare const nativeRecord: Record<PropertyKey, unknown>;
for (const nativeSource of [nativeModel, nativeRecord, null, undefined]) {
  const nativeValue: unknown = nativeData.get(nativeSource, 'name');
  const nativePresence: boolean = nativeData.has(nativeSource, 'name');
}
// @ts-expect-error The direct adapter keeps its concrete collection contract.
nativeData.models({ unrelated: true });
declare const dataSlot: Partial<DataApi>;
if (dataSlot.models) {
  // @ts-expect-error A present method still does not promise a source/model mapping.
  dataSlot.models(nativeCollection);
}

// The defaults keep their own direct identity and property-lookup contracts.
const sameSource: typeof source = defaultData.key(source);
const serialized: typeof source = defaultData.serialize(source);
const plainModels = [source];
const sameModels: typeof plainModels = defaultData.models(plainModels);
const tuple = [source] as const;
const sameTuple: typeof tuple = defaultData.models(tuple);
// @ts-expect-error Default collection snapshots are ordered arrays.
defaultData.models({});
const value: unknown = defaultData.get(source, 'label');
const absent: boolean = defaultData.has(null, 'label');
const primitive: unknown = defaultData.get('name', 0);
const key = { toString() { return 'label'; } };
const coerced: unknown = defaultData.get(source, key);
const cleanup: () => void = defaultData.observeCollection([], () => {}, {});
defaultState.subscribe(source, 'change', () => {});
const entity = { on() {}, off() {} };
const unsubscribe: () => void = defaultData.subscribe(entity, 'change', () => {}, {});
// @ts-expect-error Opaque property values are not invented from model keys.
const wrong: string = defaultData.get(source, 'label');

// Explicit undefined overlays may remove a configured capability.
Worker.setStateApi({ subscribe: undefined });
const optionalSubscribe: StateApi<never>['subscribe'] | undefined = borrowed.State.subscribe;
// @ts-expect-error A mutable slot need not retain the default subscription method.
const requiredSubscribe: StateApi<never>['subscribe'] = borrowed.State.subscribe;
// @ts-expect-error Object.hasOwn does not accept a nullish model.
defaultData.get(null, 'label');
// @ts-expect-error Undefined is nullish as well.
defaultData.get(undefined, 'label');
// @ts-expect-error The default structural observer supports only arrays.
defaultData.observeCollection({});
defaultData.subscribe(entity, 'count', (count: number) => count.toFixed());
// @ts-expect-error The default subscriber requires an event source.
defaultData.subscribe(null, 'count', () => {});
// @ts-expect-error Undefined is not an event source.
defaultData.subscribe(undefined, 'count', () => {});

// Public rendering methods expose consumer results without exposing resolved internals.
const templateView = new View({ model: source, collection: plainModels });
const serializedModel: unknown = templateView.serializeModel();
const serializedCollection: unknown = templateView.serializeCollection();

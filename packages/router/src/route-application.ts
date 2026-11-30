import { Application } from 'marionette';
import type { ApplicationConstructor, ApplicationInstance, ApplicationOptions, RegionInstance, ViewInstance } from 'marionette';
import { resolveMethod } from '@mnjs/utils';
import type { Merge } from '@mnjs/utils';
import type { RouterInstance } from './router.ts';
import type { ActiveMatch, Redirect, RouteDefinition, RouteHandler } from './types.ts';
import { clearSelection, currentApp, initSelection, switchTo } from './selection.ts';
import type { SwitchOptions } from './selection.ts';

export type ApplicationRouteLeaf = { name: string; handler?: string | RouteHandler; redirect?: Redirect; meta?: Record<string, unknown>; mount?: never; namespace?: never; region?: never; select?: never; restart?: never };
export type ApplicationRouteMount = { mount: string; namespace?: string; region?: string; meta?: Record<string, unknown>; name?: never; handler?: never; redirect?: never; select?: never; restart?: never };
export type ApplicationRouteSelect = { select: string; name: string; region?: string; restart?: boolean; redirect?: Redirect; meta?: Record<string, unknown>; mount?: never; handler?: never; namespace?: never; children?: never };
type ApplicationRoute = ApplicationRouteLeaf | ApplicationRouteMount | ApplicationRouteSelect;
export type ApplicationRouteDefinition = ApplicationRoute & { path: string };
export type ApplicationRoutes = readonly ApplicationRouteDefinition[] | Record<string, ApplicationRoute>;
export interface RouteApplicationOptions extends ApplicationOptions {
  routes?: never;
  onCleanupError?: (this: RouteApplicationInstance, error: unknown, app: ApplicationInstance<object, unknown>) => void;
}
export interface ApplicationRouteErrorContext { mount: string | undefined; phase: 'start' | 'route'; select?: string }
interface Methods {
  routes: ApplicationRoutes;
  mountRoutes(router: RouterInstance, options?: { parent?: string }): () => void;
  routeTo(match: ActiveMatch): Promise<unknown>;
  routeBranch(match: ActiveMatch, index: number): Promise<unknown>;
  onBeforeRoute?(match: ActiveMatch): unknown;
  clearMountedChild(match?: ActiveMatch): void;
  childRouteOptions(match: ActiveMatch, childName: string): Record<string, unknown>;
  getMountRegion(region?: string): RegionInstance | undefined;
  handleRouteError(error: unknown, match: ActiveMatch, context: ApplicationRouteErrorContext): unknown;
  switchTo(appName: string, selection?: SwitchOptions): Promise<ApplicationInstance<object, unknown> | undefined>;
  clear(): void;
  getCurrent(): ApplicationInstance<object, unknown> | null;
}
// Preserve core hook receivers when adding route operations to a general alias.
export type RouteApplicationInstance = Omit<ApplicationInstance<object, unknown>, keyof Methods> & Methods;
type ArgumentsFor<Props, Previous extends unknown[]> = Props extends { constructor: (...args: infer Args) => unknown } ? Args
  : Props extends { initialize: (...args: infer Args) => unknown } ? Args : Previous;
type CreatedState<Props> = Props extends { createState: (...args: never[]) => infer State } ? State : object;
type StateFor<Props> = 'state' extends keyof Props
  ? Exclude<Props['state'], undefined> | (undefined extends Props['state'] ? CreatedState<Props> : never) : CreatedState<Props>;
type DeclaredFields<Added, Routes, Children> = Omit<Added, 'routes' | 'childApps'> &
  ([Routes] extends [never] ? Pick<Added, Extract<keyof Added, 'routes'>> : { routes: Routes }) &
  ([Children] extends [never] ? Pick<Added, Extract<keyof Added, 'childApps'>> : { childApps: Children });
type FeatureInstance<Props extends object, Args extends unknown[], State, Statics extends object> =
  InstanceType<ApplicationConstructor<Props, Args, State, Statics>>;
type FeatureConstructor<Props extends object, Args extends unknown[], State = object, Statics extends object = {}> =
  Omit<ApplicationConstructor<Props, Args, State, Statics>, 'extend'> & {
    new <Provided extends Args = Args>(...args: Provided): FeatureInstance<Props, Provided, State, Statics>;
    (this: object, ...args: Args): void;
    extend<Added extends object = {}, const Routes extends ApplicationRoutes = never,
      const Children extends ApplicationOptions['childApps'] = never, AddedStatics extends object = {}>(
      this: Added extends { constructor: (...args: never[]) => unknown } ? object : (this: object, ...args: never[]) => unknown,
      prototypeProperties?: Added & { routes?: Routes; childApps?: Children } &
        ThisType<FeatureInstance<Merge<Props, DeclaredFields<Added, Routes, Children>>,
          ArgumentsFor<Merge<Props, DeclaredFields<Added, Routes, Children>>, Args>, StateFor<Merge<Props, DeclaredFields<Added, Routes, Children>>>, Merge<Statics, AddedStatics>>>,
      staticProperties?: AddedStatics & ThisType<FeatureConstructor<Merge<Props, DeclaredFields<Added, Routes, Children>>,
        ArgumentsFor<Merge<Props, DeclaredFields<Added, Routes, Children>>, Args>, StateFor<Merge<Props, DeclaredFields<Added, Routes, Children>>>, Merge<Statics, AddedStatics>>>
    ): FeatureConstructor<Merge<Props, DeclaredFields<Added, Routes, Children>>,
      ArgumentsFor<Merge<Props, DeclaredFields<Added, Routes, Children>>, Args>, StateFor<Merge<Props, DeclaredFields<Added, Routes, Children>>>, Merge<Statics, AddedStatics>>;
  };
export type RouteApplicationConstructor = FeatureConstructor<Methods, [options?: RouteApplicationOptions]>;
type Declaration = { routes?: ApplicationRoutes; childApps?: ApplicationOptions['childApps'] };
type Source = Declaration | (abstract new (...args: never[]) => Declaration);
type DeclarationOf<S> = S extends { prototype: infer D } ? D : S;
type RoutesOf<S> = DeclarationOf<S> extends { routes: infer R extends ApplicationRoutes } ? R : {};
type ChildrenOf<S> = DeclarationOf<S> extends { childApps: infer C } ? C : {};
type Namespaced<A extends string, B extends string> = string extends A | B ? string : A extends '' ? B : B extends '' ? A : `${ A }:${ B }`;
type NamespaceOf<N> = N extends undefined ? '' : 'namespace' extends keyof N ? Extract<N['namespace'], string> | (undefined extends N['namespace'] ? '' : never) : '';
type NamedChildren<C> = { [Key in keyof C as Key extends string | number ? `${ Key }` : never]: C[Key] };
type DeclaredNodes<R extends ApplicationRoutes> = R extends readonly (infer N)[] ? N
  : { [Path in keyof R & (string | number)]: R[Path] & { path: `${ Path }` } }[keyof R & (string | number)];
type CompiledNode<N, Children, Namespace extends string> = N extends { path: infer Path extends string }
  ? N extends { mount: infer Mount extends string }
    ? string extends keyof NamedChildren<Children> ? RouteDefinition : Mount extends keyof NamedChildren<Children>
      ? { path: Path; data: unknown; meta?: Record<string, unknown>; children: CompiledApplicationRoutes<NamedChildren<Children>[Mount], Namespaced<Namespace, NamespaceOf<N>>> }
      : never
    : N extends { name: infer Name extends string }
      ? Omit<RouteDefinition, 'path' | 'name' | 'children' | 'handler'> & { path: Path; name: Namespaced<Namespace, Name>; handler: 'routeTo'; data: unknown }
      : never
  : never;
export type CompiledApplicationRoutes<S, Namespace extends string = ''> = readonly (
  ApplicationRoutes extends RoutesOf<S> ? RouteDefinition
    : CompiledNode<DeclaredNodes<RoutesOf<S>>, ChildrenOf<S>, Namespace>
)[];
const joinName = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(':');

// Each compilation owns its branch nodes, independently of other data users.
type RouteAction = Pick<ApplicationRoute, 'handler' | 'mount' | 'region' | 'restart' | 'select'>;
class RouteStep {
  constructor(readonly table: object, readonly selections: ReadonlySet<string>, readonly action: RouteAction) {}
}

function definitionsOf(routes: ApplicationRoutes): readonly ApplicationRouteDefinition[] {
  return Array.isArray(routes) ? routes : Object.entries(routes).map(([path, definition]) => {
    const entryPrototype = definition && typeof definition === 'object' ? Object.getPrototypeOf(definition) : undefined;
    if (entryPrototype !== Object.prototype && entryPrototype !== null) {throw new TypeError(`Route hash entry "${ path }" must be a plain object`);}
    if (Object.hasOwn(definition, 'path')) {throw new TypeError(`Route hash entry "${ path }" cannot contain "path"; use the hash key or an array definition`);}
    return { ...definition, path };
  });
}

function mountedApplication(childApps: Declaration['childApps'], mount: string, path: string) {
  const Child = typeof childApps === 'function' ? undefined : childApps?.[mount];
  if (!(Child?.prototype instanceof RouteApplication)) {
    throw new TypeError(`Route "${ path }" mounts "${ mount }", which must be a RouteApplication class in a childApps object`);
  }
  return Child;
}

function compileTable(source: Source, namespace: string, table: object, ancestors: readonly Source[] = []): RouteDefinition[] {
  const declaration = typeof source === 'function' ? source.prototype as Declaration : source as Declaration;
  const stack = [...ancestors, source];
  const { routes = {}, childApps } = declaration;
  const mounts = new Set<string>();
  const selections = new Set<string>();
  return definitionsOf(routes).map(definition => {
    const { path, mount, select, name, handler, region, restart, redirect, meta } = definition;
    if (select !== undefined) {
      const { children } = definition as ApplicationRouteSelect;
      if ([mount, handler, children].some(option => option !== undefined)) {
        throw new TypeError(`Route "${ path }" cannot combine select with mount, handler, or children`);
      }
      selections.add(select);
    }
    if (mount !== undefined) {
      if (mounts.has(mount)) {throw new TypeError(`Route "${ path }" selects child "${ mount }", which is already mounted in this Application`);}
      mounts.add(mount);
      selections.add(mount);
      const Child = mountedApplication(childApps, mount, path);
      if (stack.includes(Child)) {throw new TypeError(`Route "${ path }" mounts "${ mount }" in a route cycle`);}
      return { path, meta, data: new RouteStep(table, selections, { mount, region }), children: compileTable(Child, joinName(namespace, definition.namespace), table, stack) };
    }
    if (typeof name !== 'string' || !name) {throw new TypeError(`Route "${ path }" requires a name`);}
    return { path, name: joinName(namespace, name), meta, redirect, handler: 'routeTo', data: new RouteStep(table, selections, { handler, region, restart, select }) };
  });
}

export function routeTable<const S extends Source>(source: S): CompiledApplicationRoutes<NoInfer<S>>;
export function routeTable<const S extends Source, const Options extends { namespace?: string } | undefined>(source: S, options: Options): CompiledApplicationRoutes<NoInfer<S>, NamespaceOf<Options>>;
export function routeTable(source: Source, options?: { namespace?: string }): readonly RouteDefinition[] {
  return compileTable(source, options?.namespace ?? '', {});
}

// A terminal route has its own start options even when it shares a child.
function selectedRouteKey(name: string, params: Record<string, string>) {
  return JSON.stringify([name, Object.keys(params).sort().map(param => [param, params[param]])]);
}

function firstStepIndex(match: ActiveMatch) {
  const leaf = match.branch.at(-1)?.data;
  if (!(leaf instanceof RouteStep)) {throw new Error(`Route "${ match.name }" was not compiled by routeTable()`);}
  return match.branch.findIndex(entry => entry.data instanceof RouteStep && entry.data.table === leaf.table);
}

function constructRouteApplication(this: RouteApplicationInstance, options?: RouteApplicationOptions) {
  if (options?.routes !== undefined) {throw new TypeError('RouteApplication constructor routes are unsupported; declare routes on the class or instance before mounting');}
  initSelection(this);
  Application.call(this, options);
}

export const RouteApplication = /* @__PURE__ */ Application.extend({
  constructor: constructRouteApplication,
  routes: {},

  mountRoutes(this: RouteApplicationInstance, router: RouterInstance, { parent }: { parent?: string } = {}) {
    return router.mount(routeTable(this), { parent, controller: this, owner: this });
  },

  switchTo(this: RouteApplicationInstance, appName: string, selection?: SwitchOptions) {
    return switchTo(this, appName, selection);
  },

  clear(this: RouteApplicationInstance) {clearSelection(this);},
  getCurrent(this: RouteApplicationInstance) {return currentApp(this);},

  routeTo(this: RouteApplicationInstance, match: ActiveMatch) {
    return this.routeBranch(match, firstStepIndex(match));
  },

  async routeBranch(this: RouteApplicationInstance, match: ActiveMatch, index: number): Promise<unknown> {
    const { signal } = match;
    const entry = match.branch[index];
    const { handler, mount, region, restart, select } = (entry.data as RouteStep).action;
    const target = select ?? mount;
    let phase: ApplicationRouteErrorContext['phase'] = 'route';
    try {
      if (signal.aborted) {return;}
      this.triggerMethod('before:route', match);
      if (signal.aborted) {return;}
      if (target === undefined) {
        this.clearMountedChild(match);
        if (signal.aborted || handler === undefined) {return;}
        return await (resolveMethod(this, handler, match.name) as RouteHandler).call(this, match, { signal });
      }
      phase = 'start';
      const key = select === undefined ? entry.params : selectedRouteKey(match.name, entry.params);
      const options = { ...entry.params, ...this.childRouteOptions(match, target), region: this.getMountRegion(region) };
      const selection = { key, signal, options };
      const selected = await this.switchTo(target, restart ? { ...selection, restart } : selection);
      if (mount === undefined || !selected) {return;}
      phase = 'route';
      return await (selected as RouteApplicationInstance).routeBranch(match, index + 1);
    } catch (error) {
      if (signal.aborted) {return;}
      return this.handleRouteError(error, match, { mount, phase, ...(select === undefined ? {} : { select }) });
    }
  },

  clearMountedChild(this: RouteApplicationInstance, match?: ActiveMatch) {
    const current = this.getCurrent();
    if (!current) {return;}
    const step = match?.branch.at(-1)?.data;
    const selections = step instanceof RouteStep ? step.selections :
      definitionsOf(this.routes).map(({ select, mount }) => select ?? mount);
    if ([...selections].some(name => name !== undefined && this.getChildApp(name) === current)) {this.clear();}
  },

  childRouteOptions() {return {};},

  getMountRegion(this: RouteApplicationInstance, region?: string) {
    return region === undefined ? this.getRegion() : (this.getView() as ViewInstance).getRegion(region);
  },

  handleRouteError(error: unknown) {throw error;},
}) as unknown as RouteApplicationConstructor;

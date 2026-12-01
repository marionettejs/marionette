# @mnjs/router: feature-owned routing

Router is an optional, independently released companion. It is renderer-agnostic:
`@mnjs/html` is the recommended choice for a new application, not a Router
requirement. Install compatible Marionette peers according to the Router manifest.
Router is a pre-v1 package with its own release cadence; read the installed
contract when selecting drivers or upgrading.

## Read the installed contract first

After installation, read `node_modules/@mnjs/router/readme.md` for setup and
capabilities, `node_modules/@mnjs/router/DESIGN.md` for detailed contracts, and
`node_modules/@mnjs/router/examples/catalog/` for the larger shipped example.
These files belong to the installed Router version, not to core's documentation
manifest. When working with HTML, use `node_modules/@mnjs/html/guide.md` and
`node_modules/@mnjs/html/LIT_DIFFERENCES.md`. Read the package versions first.
When installed files are unavailable, read `packages/router/` at the
`router-v<installed-version>` tag matching the installed release if available,
or at the release's exact source commit. The
[published example verification](#published-example-verification) links the
source used for the fixture.

Router requires Node 24.15 or newer. Check the [routing capability and driver
requirements](../guides/routing.md#use-the-optional-router-for-routed-applications)
before constructing it. A memory driver makes tests deterministic; it does not
exercise browser navigation, focus, scroll or direct-link server behavior.

## Choose a route entry

Use `select` (available in Router 0.3.0) for a named destination that starts a
registered child Application without dispatching its routes. Use `mount` when
the child owns nested routes, or `handler` to run a callback or a named method
on the current Application. See the [routing guide](../guides/routing.md) for
a working example and when to use `restart: true`.

## Conditional History downloads

When the installed Router exports `@mnjs/router/history`, applications can import
that entry conditionally to defer History downloads. Existing root named exports
remain supported. Consult the installed Router changelog before upgrading across
minor versions, and its README for bundler, preload and service-worker requirements.

## Published example verification

The runnable [routing example](../guides/routing.md#a-minimal-html-feature) is
verified with published `marionette@5.2.0`, `@mnjs/router@0.3.0` and
`@mnjs/html@1.0.0`. This is a reproducible fixture, not a requirement to pin every
application to those exact versions. The [Router 0.3.0 source](https://github.com/marionettejs/marionette/tree/d1be0a202298f0f964a5597a0e778a0df530e7ea/packages/router)
matches the example's Router release. The check runs the example with the
memory driver and JSDOM and compiles a TypeScript consumer; it does not
certify real-browser navigation.

## Browser coverage

Historical baseline: Router 0.1.1's runtime has passing **Chromium, Firefox and Playwright WebKit**
coverage for native Navigation API routing and the explicit History driver.
The [three-engine installed-archive run](https://github.com/marionettejs/marionette/actions/runs/43383924465/job/131748225100)
passed all 162 cases on each engine, with no retries or skips. It verified a
Linux-produced archive on macOS arm64; its runtime matches published Router 0.1.1.
The published 0.1.1 README predates this expanded coverage.

The [validation notes](https://github.com/marionettejs/marionette/blob/ec981e0ba43d14ea1a35695fe3b9b17ad271555d/packages/router/readme.md#known-native-webkit-differences)
describe the tested engine versions and two native WebKit differences involving
fragment removal and overlapping Back calls. In those Back cases, `back()` can
resolve `false` even after a destination becomes ready. Playwright WebKit coverage
does not establish behavior in every shipping Safari or iOS version.

## A minimal HTML feature

The [main routing guide](../guides/routing.md#a-minimal-html-feature) contains the copyable Router/RouteApplication HTML example and its startup, navigation, teardown and memory-driver testing instructions. That exact example is executed by the companion documentation check.

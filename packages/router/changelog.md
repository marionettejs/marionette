# Changelog

## 0.3.2

> Back said “I’m here!” before we got there.

- A pending `router.back()` now resolves to `false` when you call `router.stop()`
  or `router.destroy()`, even if the driver finishes the trip later (#3915, #3971).

## 0.3.1

> We told Santa the locale was optional. Then we made him put it in the address.

- Generate and match relative child routes under an optional prefix such as
  `{/:lang}?`. Both `/docs/routing` and `/en/docs/routing` now round-trip
  with the expected parameters (#3941).
- Preserve a bare trailing `#` across named redirects when the next hop
  omits `hash`. Use `hash: ''` to clear the fragment (#3936).

## 0.3.0

- Add terminal `select` routes to start a registered child Application without
  mounting another route table. Selection identity combines the compiled route
  name and its own path params; `restart: true` opts into a fresh start.
- Use the existing Region, start-options, and route-error hooks for terminal
  selection. Start failures identify the child as `context.select`. Existing
  mount and handler error contexts are unchanged.

## 0.2.0

- Add the public `@mnjs/router/history` entry, exporting the named
  `historyDriver` factory in ESM and CommonJS with matching declarations.
  Applications can dynamically import this entry when the Navigation API is
  absent, before starting Router.
- Preserve every existing root named export, including `historyDriver` and
  `navigationDriver`, and preserve native driver selection and runtime behavior.
  The standalone History entry is built independently from the same source;
  its factory has a distinct identity from the root factory.
- Document capability preparation, production graph verification, and excluding
  History-only assets from eager preload and service-worker install precaching
  while retaining runtime script caching.

This is an independently versioned Router minor release. Applications using
`^0.1.1` must explicitly update their dependency range to adopt 0.2.0. The
Marionette peer and Utils dependency remain `^5.0.1`; the Node floor remains
24.15.0.

See the [README](readme.md#download-history-only-when-needed) for the entry contract,
application requirements, browser evidence and direct unbundled root limitation.

# Provenance

## Lit HTML

- Upstream package: `lit-html@3.3.3`.
- Registry archive: https://registry.npmjs.org/lit-html/-/lit-html-3.3.3.tgz
- SHA-512 integrity: `sha512-el8M6jK2o3RXBnrSHX3ZKrsN8zEV63pSExTO1wYJz7QndGYZ8353e2a5PPX+qHe2aGayfnchQmkAojaWAREOIA==`.
- SHA-1: `a63fd02fb8c1c7b7057ee805ab6c612fdebef0b1`.
- Retrieved from the local npm cache and verified against the installed package lock on 2026-11-07 UTC.
- Repository: https://github.com/lit/lit/tree/lit-html%403.3.3/packages/lit-html

Authoritative TypeScript inputs were recovered from the archive's `development/*.js.map` and `development/directives/*.js.map` `sourcesContent`. Pristine test fixtures, package metadata, and the exact package license are retained under `vendor/lit-html-3.3.3/`. Its `sources.json` records exact map selectors and SHA-256 hashes for 28 unused implementation copies removed from the checkout. `UPSTREAM.md` describes verified recovery from the pinned archive. The selected implementations were copied to `src/` and modified there. The archive has no `gitHead`, so its verified package digest, rather than an inferred commit, identifies the source.

The archive's full license names **Copyright (c) 2017 Google LLC**. Individual file headers include 2017, 2018, 2020, 2021, 2022 and 2024 Google LLC notices and are retained verbatim. No later upstream copyright text is substituted for this exact release's actual notice.

The fork namespaces template, directive and root brands, rejects dynamic events and element-slot bindings, and retains synchronous directives with guarded same-parent moves. It preserves escaping and Trusted Types. HTML 2 removes static composition, asynchronous directives, connection tracking and custom sanitizer hooks. See [compatibility](LIT_DIFFERENCES.md) for the supported subset.

## Marionette adapter

- Upstream repository: https://github.com/marionettejs/marionette
- File: `packages/adapters/src/dom/lit-html.ts`.
- Verified GitHub content blob: `8898079743dc3f19afae81594783175858325fbf`, fetched 2026-11-07 UTC.
- Integration target: published `marionette@5.0.1` (MIT).
- Tested core tarball integrity: `sha512-fBH50sZOjTp1xIybsdKrhjVmNtvUVN1pGDu6yMq5LWMroSDgMfDbu/7EKHHdij7ZK5NAl+JL7dQ4sFIxeWOvNw==`.

HTML 2 keeps one bounded ChildPart per element in a WeakMap. The adapter exports `setContents` and the `HtmlDomApi` object with `setContents` and `detachContents`. `HtmlDomApi.detachContents(element)` invalidates that range. A standalone `render(nothing, root)` empties its own range and preserves its boundaries. The adapter has no WeakSet or attachment notification methods. The original Marionette license, **Copyright (c) 2020 Paul Falgout**, is included in THIRD_PARTY_NOTICES.md.

## Distribution

The npm file allowlist includes full licenses, this provenance, compatibility documentation, sources and compiled output. Generated declaration/source maps have their corresponding sources in the archive. `@types/trusted-types` is a production type dependency because the public declarations refer to it. Test/browser/build dependencies are development-only. The package is independently published; subsequent releases still require explicit approval.

## Upstream regression tests

The checkout retains eleven pristine fixture and support files from the `lit-html@3.3.3` tag, including their BSD headers and a manifest of Git blob IDs and URLs. The runner exercises the synchronous subset described in [LIT_DIFFERENCES.md](LIT_DIFFERENCES.md). See [UPSTREAM.md](UPSTREAM.md) for the marker helper and recovery checks.

The static-template and browser is-server implementations are recovered from the same verified npm archive's `development/static.js.map` and `development/is-server.js.map` sourcesContent. Their source-map selectors and digests are retained in `vendor/lit-html-3.3.3/sources.json`.

## Historical source organization (2026-11-08)

The core is named `src/renderer.ts` for clarity; it remains derived from the
pristine upstream `lit-html.ts` source identified in the recovery manifest. `src/template.ts` contains
its runtime scanner/preparation. The public package exports have not been
renamed. Original copyright headers and complete notices remain intact.

The experimental compiler, Vite integration, compiled-only runtime and their
validation work were extracted before this initial runtime-only package. A
verified full working-tree backup and extracted files are preserved separately;
the separate archive records recovery details. No compiler runtime protocol is shipped here.

## Historical 1.0.0 changes

The 1.0.0 package addition imports the reviewed runtime-only source with the focused
upstream-derived fixes described below. Its source originates from the November 8, 2026
0.1.0-alpha.0 freeze, whose historical archive SHA-256 is
`d1089e973cf2a0c3efc06ea92f65bc1530534b5ad768b5ff323daf6590430ddb`.
The version and package documentation changed, so that digest does not identify
the published 1.0.0 archive. This section records package preparation, not a
registry integrity receipt. Core skills and renderer defaults were outside
that package-only change.


### Post-freeze compatibility fixes

- `asyncAppend` mapper inference follows merged Lit commit
  [16507ef656417c9c53a55a02a44a563bbbf2c484](https://github.com/lit/lit/commit/16507ef656417c9c53a55a02a44a563bbbf2c484).
  This changes declarations only, not runtime behavior.
- `keyed` disposes previous child content before replacement, based on open
  [Lit PR #5413](https://github.com/lit/lit/pull/5413), head `022c3dad`.
- `styleMap` decodes escaped CSS property names for CSSOM updates and removal,
  based on open [Lit PR #5396](https://github.com/lit/lit/pull/5396), head `5a85c133`.

The two pull requests are not represented as upstream releases or merged fixes.
Local public-API regression tests exercise the adopted behavior. Pristine vendored
Lit 3.3.3 fixtures remain unchanged; implementation sources are recoverable with verified hashes for comparison.

### Nested synchronous directive disposal

Public regressions discovered that replacing a synchronous wrapper such as
`guard` could leave its nested async directive connected, allowing a stale `until`
promise to replace current content. This also occurs without `keyed` and is not
fixed by PR #5413 alone. The local fix lazily installs a disposal hook on synchronous
directive ancestors already tracked in the sparse async ownership tree. Permanent
replacement disconnects their descendants and removes their ownership branch;
ordinary detach/reconnect keeps the existing recursive lifecycle. Existing
`AsyncDirective` hooks and synchronous failure propagation are unchanged. No hook
is installed and no additional render-path work occurs for trees without async
directives. Public tests cover duplicate same-version directive classes, detached
replacement, repeated lists, cached DOM, and multi-expression attributes.

### Browser-recognized comment endings

The authored template scanner also recognizes `--!>` as an HTML comment ending.
Browsers already recognize that ending; treating the following bindings as comment
text left internal markers visible and skipped the unsupported-event diagnostic.
Public tests cover attribute/text values and updates, expressions inside comments,
escaping, and event-binding rejection. This is a local binding-correctness fix,
not a claim of an untrusted-value injection exploit. The pristine upstream scanner is recoverable from the pinned archive; the test
utilities remain unchanged in the checkout.

### Cross-platform tool lock repair

The imported lock contained versionless optional Rollup platform entries. Complete
Rollup 4.63.5 records were restored from this repository's ancestor
`39e3833f59d77874aa98ce1c6804723e6fc43cb6`, preserving exact versions, registry URLs
and integrity hashes. A dependency-free preinstall check rejects incomplete
optional entries. No runtime or development dependency version was upgraded.

### Property-boundary corrections

Property names retain JavaScript casing, so declared camelCase callback setters
are not mistaken for native lowercase event handlers. Single-expression property
slots may pass foreign template objects opaquely by identity; foreign directives
and wrong-engine render positions retain their diagnostics. Public regressions
exercise both build conditions, custom setters and security negative controls.

## HTML 2

The synchronous renderer folds template preparation back into the renderer module so the scanner and part constructors have no cyclic runtime imports. Earlier organization and asynchronous lifecycle notes above are historical. The adapter owns bounded ranges without connection bookkeeping. The package ships the original licenses. The repository retains the pristine fixtures for testing. See [migration](MIGRATION.md) for public changes.

# Testing Marionette

Tests protect public contracts. Source folders describe implementation; test
folders describe the behavior a consumer can rely on. New tests should use a
shallow contract-oriented suite and explicit imports, fixtures, and cleanup.
Do not move a regression merely to match an internal refactor.

## Stay within the supported lifecycle

Use the [View lifecycle contract](../docs/api/view.md#lifecycle-hooks-and-events)
as the boundary for runtime tests. Valid adapters must return working cleanup
callbacks. Synchronous registration, construction, render, and teardown exceptions
abort the operation; do not write tests promising rollback, remaining cleanup after
a throw, usable partial instances, or recovery on the next notification.

Public API access is necessary but does not by itself make a scenario supported.
Retention checks and mutation survivors must not drive new per-instance recovery
bookkeeping or guards around unsupported mutation during a callback. Present a real
consumer case and the complexity/performance tradeoff for an explicit maintainer
decision before expanding the contract. Keep coverage for successful subscription
release, ordinary ownership/idempotence, and documented asynchronous Application
readiness, cancellation, and restart. Reviewer prompts must carry this distinction.

## Production bundle from candidate tarballs

Run `npm run test:docs-production -- --artifact-dir /absolute/path/to/five-tarballs --report /absolute/path/to/production-report.json` to install and build the delivered records example in isolation. It checks a subdirectory deployment through an explicit local HTTP hosting policy, browser failure/retry and cancellation, keyboard/focus, and an upgrade to a second hashed build. It does not verify a remote CDN or production account configuration.

## Application starter

From the repository root, run `bash test/fixtures/check-starter.sh` with Git,
tar and the pinned Node/npm toolchain. The Linux and Windows package smoke jobs
run the same check on pull requests and master pushes. It extracts the committed
starter into a temporary directory outside the checkout, runs `npm ci` against
the registry lock, then runs the starter's check script. The `docs-package` fixture
also runs the installed `create` command offline, moves the app outside the
fixture, installs the four exact candidate tarballs, verifies the external
dependency graph and runs the generated app's `check` script.

To create the reproducible download from the same revision, use Git with
`archive --mtime` support.

```sh
TZ=UTC git -c core.autocrlf=false archive --format=zip --mtime=2000-01-01T00:00:00Z \
  --prefix=small-victories/ -o starter.zip HEAD:examples/starter
```

After a framework or renderer release, update the direct pins and lock
in `examples/starter` deliberately. Dependabot covers the development tools.
Verify the extracted app with Enter and the button, then update the website
download only after its public dependencies and advertised commands work.

## Consumer Node LTS checks

The Documentation workflow builds with the pinned source toolchain, then runs
`npm run check:docs-installed -- --artifact-dir <five-tarball-directory>` on
Node 22.22.2, latest 22.x, 24.15.0, latest 24.x, 26.0.0 and latest 26.x.
It installs all five tarballs and checks ESM/CommonJS behavior, packaged helpers,
executable documentation and consumer lint, test, TypeScript and Vite recipes.
These are required checks. CI also requires the full package fixture suite on
latest Node 26. Release promotion requires both Node 26 versions to pass all
package fixtures and installed documentation recipes against the same immutable
five-tarball candidate, without rebuilding it on the consumer Node version.

## Browser CI environment

The CI browser, agent-reference and timing jobs, release candidate build, and HTML
verification run in the official Playwright Noble container, pinned by version
and registry digest. The image supplies browser binaries and system
libraries; the jobs still install the exact source Node/npm toolchain, run as a
non-root user with private IPC, and launch Chromium, Firefox and WebKit before
running the existing suites. Provisioning failures remain failures, not skipped
test coverage. The root jobs use the release profile; HTML verifies its own
independently maintained Playwright installation.

When upgrading Playwright, update the matching image version and verified digest
in the affected workflows. The container regression tests reject stale pins.
The reporting-only timing job downloads the exact base revision's Chromium into
a separate temporary cache without installing OS packages. It uses that cache
only for the base measurement and retains the candidate image's browser cache.
Reports still reject comparisons when browser or package versions differ.

## Choose the smallest useful check

| Contract | Location | Command |
| --- | --- | --- |
| Public runtime behavior | `unit/` | `npm test -- test/unit/region-lifecycle.spec.js` |
| Pure events, Radio, utilities and data | Vitest Node project | `npm test -- --project=node` |
| DOM and lifecycle behavior | Vitest DOM project | `npm test -- --project=dom` |
| Real focus, events, DOM adapters and package behavior | `browser/` | `npm run test:browser -- --project=chromium -g 'focus'` |
| ESM and CommonJS declaration consumers | `types/` | `npm run build && npm run test:types` |
| Installed ESM/CJS/Vite/TypeScript and executable docs | `fixtures/` | `npm run test:fixtures -- --fixture esm-node` |
| CLI, release, docs, performance and benchmark infrastructure | `tooling/`, `release/`, `docs/`, `performance/`, `agent-benchmark/` | `npm run test:tooling` |
| Static production import graph | `source/` | `npm run test:source` |
| Standalone Data and Data/Adapters against npm 5.0.1 and the local candidate | `package-compatibility/` | `npm run build && npm run test:package-compatibility` |
| Built ESM/CJS/UMD exports | `dist/` | `npm run test:dist` |
| Consumer documentation, package discovery and runnable recipes | `docs/`, `agent-docs/` | `npm run docs:check` |
| Published Router/HTML example and TypeScript consumer (Node 24.15.0+) | `docs/router-companion.mjs` | `npm run docs:check-router` |

`npm ci` uses the pinned toolchain and builds packages through `prepare`. `npm test`
is deliberately fast: it runs unit tests without a hidden type/build pretest.
After source edits, rebuild before directly invoking consumer types, browser or
distribution checks. `npm run verify` rebuilds and checks lint/types/unit contracts;
Verification runs each step to completion; CI job time limits bound CI runs.
`npm run verify -- --full` adds both coverage reports, source/distribution checks,
real browsers, documentation checks, and every installed fixture.
`--full` also warms the pinned agent environment and runs the reference app plus
positive/negative corpus controls. They can be invoked separately with
`agent:cache`, `test:agent-app`, `agent:reference`, and `agent:fixtures`. These
commands never invoke a model.

Application authors can use the [consumer testing guide](../docs/guides/testing.md)
for a small installed-package recipe. Repository docs checks execute the actual
published-page fences and consumer commands; passing them demonstrates recipe and
delivery correctness, while independent tasks assess reader effectiveness.

The installed-doc check executes the quick start's project setup commands in a
clean workspace, substituting each exact Marionette npm version spec with its
supplied candidate tarball, then builds its HTML and JavaScript. To also check the
rendered result in Chromium, Firefox and WebKit, run
`npm exec -- node test/docs/quick-start.mjs .package /absolute/path/to/five-tarballs --browser`
after `npm run docs:package`. The browser harness stays outside the consumer app.
Installed-doc checks require registry access for third-party dependencies; they
install Marionette packages from the supplied local tarballs. The quick-start
report records the original documented setup, executed commands and exact candidate
bytes tested. This check does not verify a registry installation.

`npm run lint` never edits files. Use `npm run lint:fix` explicitly. Lint rejects
focused/disabled unit tests, missing assertions, unawaited async assertions, and
floating promises in tooling. `npm run check:public-tests` rejects private members,
private overrides and internal source imports in runtime tests and helpers; review
must still catch indirect private access that static syntax cannot identify.
`npm run check:workflows` rejects duplicate YAML keys and runs SHA-256-pinned
actionlint. Its first run downloads a verified archive into `test/tmp/tools/`;
subsequent runs reuse and verify that archive. ShellCheck and Pyflakes are not
implicitly discovered from a developer's PATH.

## Repeat and diagnose

Use `npm test -- <file> -t '<test name>'` for one contract, or `npm run test:watch`.
For order failures, record and replay the seed:

```sh
npm test -- --sequence.shuffle --sequence.seed=20260908
```

Unit CI emits `test/tmp/unit-results.xml`. Playwright emits JSON and JUnit results,
HTML reports, failure screenshots and traces under `test/tmp/browser/`; retries
are disabled so flakes remain visible. Run `npx playwright show-report
test/tmp/browser/report` or open an individual retained trace. Browser tests use
Chromium, Firefox and WebKit from the checked-in release profile.

## CI jobs

The Node 24 CI suites run in parallel: core checks and unit coverage, tooling
coverage, browser contracts, exact-installed Router archive browsers, agent
reference controls, and Linux package fixtures.
Each job installs and builds its own checkout and uploads its own reports. The
`Node 24` aggregate check also requires the Node 26 LTS package fixture job;
all seven required suites must succeed. A failed, cancelled, or skipped suite
does not pass the aggregate check. macOS package smoke
runs alongside these jobs. Windows package smoke runs on pull requests and master
pushes, including GNU tar archive portability tests under Git Bash before exact
candidate restoration and the package fixtures.
On PRs, Linux and macOS run `bash test/fixtures/smoke.sh` after restoring
the exact candidate. Windows runs the same fixtures from native PowerShell so
Windows drive-letter paths use the system tar. Both paths supply candidate
tarballs to `cjs-node`, `standalone-packages`, `core-types`, `vite`,
`cjs-adapters`, `collection-removal-survivors`, and `docs-quick-start`. Every selected
fixture runs even when an earlier fixture fails; any failure fails the smoke job.
Reports are written to `test/tmp/fixture-reports/smoke-*.json`.
Master pushes retain the full fixture inventory. Smoke results do not certify a
release; manual release candidates still require the complete exact-artifact gates.

Each suite uploads the following repository report paths:

| Artifact | Uploaded paths |
| --- | --- |
| `coverage-node-24` | `coverage/`, `test/tmp/unit-results.xml`, `test/tmp/test-package-consumer/` |
| `tooling-node-24` | `coverage/tooling/`, excluding temporary `coverage/tooling/tmp/` data; retained for 7 days |
| `browsers-node-24` | `test/tmp/browser/results.json`, `test/tmp/browser/results.xml`, `test/tmp/browser/report/`, `test/tmp/browser/results/`, `test/tmp/router-diagnostics/`, `test/tmp/performance/browser-report.json` |
| `router-browser-candidate` | Canonical Linux producer's `${RUNNER_TEMP}/router-browser-candidate/`: exact `.tgz`, adjacent `router-candidate.json` and SHA-256 file |
| `router-browsers-node-24` | macOS verifier's `${RUNNER_TEMP}/router-browser-verification/` (archive identity, installed lockfile, per-engine execution results and `browser-evidence/`), received `${RUNNER_TEMP}/router-browser-candidate/`, `test/tmp/router-browser/`, `test/tmp/router-browser-probes.json` |
| `agent-reference-node-24` | `test/tmp/agent-reference-app/`, `test/tmp/agent-reference/reference-report.json`, `test/tmp/agent-reference/artifacts/artifact-input.json`, `test/tmp/agent-fixtures/fixture-controls.json` |
| `fixtures-node-24` | `test/tmp/fixture-reports/` |

Release promotion runs its separate exact-artifact validation when triggered;
its elapsed time is independent of the regular CI suites.

## Coverage means observable execution

`npm run coverage` reports library coverage at `coverage/library/index.html`, with
LCOV and JSON summaries alongside it. Every authored production file in the core, adapters, data, utils, radio and
test helper sources is included, including unexecuted files. Functions remain at 100%. Each file defaults to 100% for
all metrics; `config/coverage-exceptions.json` records the few private defensive
branches that valid public operations cannot reach. Limits are absolute uncovered
counts per file and globally, so adding code cannot dilute them. Ratchet a limit
down when public tests cover it; any increase needs an explicit reviewed reason.
Do not hide uncovered code with ignores or test manufactured private states.

The independently built `packages/html` renderer has its own source-mapped
`npm run coverage:html` report, including unexecuted authored sources, and
`npm run lint:html` for its authored TypeScript and tooling. Its pristine upstream
fixtures and generated output are not treated as authored production files.

`npm run coverage:tooling` separately reports the core script/build modules, including
zero-coverage files, at `coverage/tooling/index.html`. It captures subprocess CLI
execution as well as in-process tests. This report must not inflate the library
percentage. Review release failure/recovery tests together with the percentage;
a high count of mocked decisions alone does not prove the command works. The release
CLI subset has separate minimums of 90% lines/statements, 70% branches, and 100%
functions in `config/release-coverage.json`; all other tooling remains visible in
the report, including unexecuted files.

## Public operation models

`npm run check:api-contracts` verifies the source-derived public inventory and its
explicit semantic/evidence mappings. It runs in normal verification, CI and packed
candidate validation. Regeneration requires reviewing the changed public contract;
see `scripts/api-contracts/README.md`. It does not replace behavioral tests.

`npm run test:model` replays deterministic consumer-owned lifecycle models; these
also run in the normal unit suite. `npm run test:mutation` measures a bounded
ownership/subscription subset with two workers and a ten-minute deadline. The
manual Mutation workflow retains complete and partial reports. See
[model replay and measured survivors](unit/model-based/README.md).

`npm run test:mutation -- --profile release` selects only release authorization,
channel selection and immutable npm recovery decisions. It uses Node's test runner
through Stryker's command runner with the same two-worker, ten-minute bound and
retained source/test/lock hashes. It does not contact npm or GitHub. The separate
end-to-end release CLI fixtures remain required; this pilot is not evidence for
every publication failure path. Neither profile enforces a mutation score.
The empty `scripts/.babelrc` keeps native Node tooling outside the library's Babel
build presets, including when Stryker parses release scripts with its own Babel.

## Locked consumer fixtures

Each fixture commits its external dependency lock. The runner copies each consumer
into a unique OS temporary directory outside the checkout, overlays the five exact
candidate packages, verifies the external dependency graph is unchanged, and uses
`npm ci`. It strips inherited checkout tool paths and `NODE_PATH`. Concurrent
attempts own independent install/output/cleanup directories.

Without artifact inputs, the runner builds and packs once. To validate a candidate:

```sh
npm run test:fixtures -- --artifact-dir release --report test/tmp/fixtures.json
```

Release hosts may divide the complete inventory deterministically with
`--shard-index <one-based-index> --shard-total <count>`. Supply both options, do not
combine them with `--fixture`, and require every shard so their union preserves the
full fixture contract.

All five explicit tarball flags are also accepted together. Partial/mixed inputs
fail before installation. Reports include artifact and lock hashes, installed
graphs, output, stage, status and elapsed time for every attempted fixture.
To intentionally refresh one external graph, use `npm --prefix
test/fixtures/<name> update --package-lock-only --ignore-scripts`, review its
manifest and lock together, then run that fixture. Never delete locks during tests.

## HTML renderer for documentation checks

The default examples use independently versioned `@mnjs/html`. Before
`docs:check`, `check:docs-examples`, `check:docs-installed`,
`test:docs-production`, `verify -- --full` or `release:validate`, prepare its
published registry archive:

```sh
npm run docs:prepare-html
```

[The renderer pin](../config/docs-html.json) records the published version and
SHA-512 integrity. Update both with the README and quick start after verifying
the npm release. `MNJS_HTML_TARBALL` can point to another copy of those exact
bytes. Documentation and fixture reports record the renderer separately from
the five coordinated tarballs. The HTML workflow tests the checkout candidate.

The fixture runner prepares this dependency when `docs-quick-start` is selected,
unless an explicit archive is supplied. Registry installation in the public quick
start requires the documented HTML version to be published before this guidance
is released or deployed.

## Exact release candidates

The independently versioned router follows its
[release procedure](../packages/router/RELEASING.md). The core
publisher below remains limited to its five framework packages. Its browser
check uses `playwright.core-release.config.mjs`, preserving the exact core
inventory while router-owned cases have separate Chromium, Firefox and WebKit
certification. The existing browser job runs the source-checkout Router cases. A separate
canonical Ubuntu producer prepares one archive from clean source. The dependent
GitHub-hosted `macos-15` arm64 job checks out that exact producer SHA, receives the
archive and adjacent preparation receipt, and verifies the recorded digest before
running `test:router-tarball -- --artifact ... --sha256 ... --registry-peers --browser`.
It requires matching producer/archive/verifier commits and clean verifier source
before and after execution. Each engine executes independently with the pinned
configuration, including sandboxed Chromium. A known launch failure blocks that
engine without another launch attempt; partial evidence never passes certification
or the required job. These are macOS archive-browser results. Earlier Linux
archive sandbox failures are not certified by this lane. Host security policy is
unchanged. The Router
validator requires the full inventory once per engine, actual executable versions
and zero failures, retries or skips. Playwright WebKit results do not certify
every shipping Safari/iOS version.
The native tests assert the pinned WebKit engine's
[documented differences](../packages/router/readme.md#known-native-webkit-differences)
explicitly; they do not skip those cases or normalize Router runtime behavior.
Passing this inventory includes those differences and does not establish native
behavior identical to Chromium or Firefox. Separate native diagnostics preserve
the raw receipts in `test/tmp/router-diagnostics/`.
Installed per-engine JSON/blob/trace evidence and the merged report live under
`test/tmp/router-browser/` and are copied to the receipt's `browser-evidence/`
directory, including on failure. The verification receipt distinguishes blocked
engines with zero cases from engines that ran and failed. The installed lockfile
is retained even when browser certification fails.

From a clean committed checkout:

```sh
MNJS_SKIP_PREPARE=1 npm ci
npm run release:artifact -- --output release
npm run release:validate -- --artifact-dir release
npm run release:verify -- --artifact-dir release --require-validation
```

`config/release-validation.json` declares the required browser file/title identities
and installed-consumer fixtures. Update this inventory when intentionally changing
the release test surface. Certification requires every declared browser case in
every engine from the release profile, plus every fixture; a reduced passing report
cannot silently reduce the release requirements.


The release workflow uploads immutable input packages before validation. Independent
source, tooling, documentation, distribution, browser and fixture lanes write
`candidate-validation-<group>.json` and matching checksums. `release:validate --group
<group>` runs one lane; `release:validate --join` checks all six lane records and
produces the same complete certificate as the local command above. The final job
requires every lane, platform shard and consumer Node job to succeed, then verifies
all logs, browser cases and locked fixtures before uploading `certified-candidate`.
Missing, failed, stale or altered evidence blocks that gate. Re-running a lane
revokes its previous result and any complete certificate in that directory.

CI and documentation candidates use `release:artifact --validation-only`. They retain
the actual source repository, including forks, and cannot satisfy publication's
`--require-validation` verification. Their same-run compiled-output archive binds
all generated files, the renderer archive, source commit, lockfile and toolchain to
a SHA-256 value obtained from the producer job. It is a build transfer, not a cache
or publication input. Fixture, browser, documentation and agent-reference consumers
reuse the original package tarballs; they do not rebuild them.

Master CI remains distinct from release certification: its current aggregate does
not produce the complete release certificate or promotion rehearsal. Publication
continues to require a successful trusted manual dry run on the exact merged SHA.
A PR-head artifact, a different merge commit or an ordinary CI artifact cannot replace
that certification. Consolidating those workflows would require routing master CI
through the complete trusted certifier, rather than accepting its current artifact.

Candidate validation runs required checks and tests browser/distribution/fixture
consumers against the original tarballs. Its separate validation record binds logs,
three-engine browser results, fixture results and lock hashes to the immutable
release evidence. Failed/incomplete/mismatched evidence cannot be promoted.
`config/release-promotion.json` separately authorizes stable publication and one
exact prerelease version. Publication requires the checked-in policy to enable
the intended release channel, plus a successful manual dry run
on the same merged source commit, an explicit publish dispatch with that certification
run ID, and approval of the `stable-release` environment. Validation never grants
publication permission.

Publication preflight and both publication job conditions require the canonical
GitHub repository ID `2965621` as well as `marionettejs/marionette`. The former v5
repository is now `marionettejs/marionette-develop` (ID `306411262`); reusing the
canonical name cannot authorize that repository. Publish preflight requires the
actual `GITHUB_REPOSITORY_ID` explicitly and never defaults it from policy.

Before publishing, verify all five npm trusted publishers in authenticated npm
settings: organization/user `marionettejs`, repository `marionette`, workflow
`release.yml`, environment `stable-release`, and direct `npm publish` permission
(required by this workflow).
The five configurations were replaced after the repository swap under separate
settings approval. Verify the saved fields and the pending connections' first-publish
deadlines before publication. A new connection may remain pending validation until its first
successful publication.
npm's [documented configuration fields](https://docs.npmjs.com/trusted-publishers/#for-github-actions) do
not expose an immutable repository-ID readback. A matching name or "Valid" status
does not prove how npm binds IDs internally; the repository-ID enforcement above
is our independently verifiable GitHub-side guard. Settings verification and
publication approval remain separate from passing this guard.

When a published release becomes a historical documentation version, add its
already-existing tag to Context7's `previousVersions` during the next release
preparation. Never add an unpublished tag or advertise the version being prepared
as an available historical release.

## Dependency maintenance

Update related test runner and coverage-provider pins together, with their lockfile
and actual suite validation. Root development dependencies never belong in a
published runtime graph. The narrow Stryker override of `typed-rest-client`'s `qs`
pin selects 6.17.1 to avoid its reported denial-of-service advisories; remove that
override when Stryker's dependency chain accepts a fixed version natively. Every
mutation/benchmark run remains development tooling with explicit scope and limits.

The root and the `consumer-lint` and `data-package-starter` fixture manifests
temporarily pin minimatch 11.0.8 for
[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249).
The root also pins test-exclude's glob to 14.0.6: glob 13 bundles the old matcher,
and its raw entry point expects pattern parts that minimatch 11 changed. Keep the
exact pins as the verified pair, review newer security patches, and update all
three locks together with lint, tooling coverage, bounded mutation and affected
installed-consumer checks. Remove each minimatch override when its parent chains
accept a patched version natively; remove the glob override when test-exclude
accepts a compatible glob with a patched bundled matcher. Recheck discovery with
the repository's include/exclude configuration when changing either dependency.

Dependabot proposes weekly root tooling updates, with TypeScript ESLint, Vitest,
and Stryker packages grouped by tool before the remaining development dependency
minor and patch updates are grouped together. Other root major upgrades remain
separate. Certification-pinned Playwright, Backbone, jsdom, Rollup,
`@rollup/plugin-terser` and terser updates have their own version-update group;
the HTML policy separates its applicable Playwright, jsdom, Rollup and terser pins
the same way. These groups keep direct pinned updates out of routine tooling PRs.
They do not update certification metadata or coordinate the root and HTML PRs;
those changes still require deliberate validation. The groups share each policy's
existing open-PR limit, and unrelated updates can still change transitive lockfile
entries, so the existing pin checks remain necessary. Security groups are unchanged
and may combine pinned and routine fixes.
Weekly GitHub Action minor and patch updates are grouped; major upgrades
remain separate. Monthly consumer-fixture updates preserve review of their independent
lockfiles. These groups apply to version updates; security updates remain separate.
Local Marionette package versions are excluded from these automated updates. The
bot never merges changes; browser profile pins and all affected consumer contracts
must still pass review and CI.
Configuration follows GitHub's [Dependabot options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference).

## Optional testing helper package

`npm run test:helpers` checks the separate `@mnjs/test` public API. After building,
`npm run test:helpers:consumer -- --browser` packs it and checks ESM/CommonJS,
declarations, JSDOM, Vitest Browser Mode and Playwright gallery consumers in an
isolated temporary workspace using a committed dependency lock and stable
Marionette 5.0.0. Logs and an artifact-bound report are written to
`test/tmp/test-package-consumer`; use `--output /absolute/path` to choose another
report directory.
The [package guide](../packages/test/readme.md) documents tool integration and
its limits; reusable [consumer examples](../packages/test/examples/README.md) live
beside the package. Normal `npm run verify` and core CI run the non-browser packed
consumer after building. Browser examples are an explicit additional check.
Core low-level tests remain independent of this helper package.

With a Cypress binary and display dependencies already installed, add `--cypress`
to run the actual component smoke and expected-failure probes from the same packed
consumer. The report retains the real runner's version, per-test outcomes and
failure messages. Dependency installation keeps binary downloads disabled.

For independent helper publication, follow the [helper release procedure](../packages/test/RELEASING.md).
It certifies a single archive from the final merged revision and publishes that
same archive only after separate approval. Supply `--artifact /absolute/path.tgz
--sha256 RECORDED_SHA256` to verify an existing archive without packing again.
The coordinated five-package release commands above do not release this helper.

The helper archive ships consumer onboarding and its version-matched `guide.md`.
Packed checks verify both files and their relative links/anchors, execute the
README's own Vitest configuration/test, then exercise the reference recipes.
Repository examples follow `master`; validate their merged destinations before
publication as described in the helper release procedure.

The dedicated Router documentation check installs published Router 0.1.0, HTML
1.0.0 and Marionette 5.0.1 in an isolated consumer fixture. These pins identify
reproducible evidence, not a mandatory application stack. It executes the actual
routed HTML guide with `memoryDriver`, tests loading/retention/failure/cancellation
and cleanup, and compiles public TypeScript imports. It runs in the source Node
24 documentation job, separately from core's Node 22 consumer matrix. Memory/DOM
checks do not establish native-browser behavior. Update pins and evidence together
when intentionally testing a later companion release. No package is published by
this check.

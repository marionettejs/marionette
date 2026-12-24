import assert from 'node:assert/strict';
import { htmlCandidate } from './html-candidate.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { releasePackages } from '../../scripts/release/packages.mjs';

// Verify the normal staged package, not a separate documentation-only candidate.
// Run after docs:package and the package builds. No registry Marionette is used.
// --artifact-dir consumes tarballs packed with the source toolchain on another Node.
const root = resolve(import.meta.dirname, '../..');
const { values } = parseArgs({ options: { 'artifact-dir': { type: 'string' } } });
values['artifact-dir'] ||= process.env.MARIONETTE_ARTIFACT_DIR;
const directory = realpathSync(mkdtempSync(join(tmpdir(), 'marionette-installed-docs-')));
const artifacts = join(directory, 'artifacts');
mkdirSync(artifacts);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const run = (command, args, cwd = directory) => execFileSync(command, args, {
  cwd, encoding: 'utf8', timeout: 120_000,
  env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '--no-global-search-paths' },
});
const npm = args => run(process.execPath, [process.env.npm_execpath, ...args]);
const report = { passed: false, node: process.versions.node };

try {
  assert(process.env.npm_execpath, 'Run through npm run check:docs-installed');
  report.npm = npm(['--version']).trim();
  const packs = values['artifact-dir'] ? readdirSync(values['artifact-dir'])
    .filter(file => file.endsWith('.tgz')).map(filename => {
      const path = join(artifacts, filename);
      cpSync(resolve(values['artifact-dir'], filename), path);
      const manifest = JSON.parse(run('tar', ['-xOf', path, 'package/package.json']));
      return { name: manifest.name, filename, sha256: hash(readFileSync(path)),
        files: run('tar', ['-tf', path]).trim().split('\n').map(file => file.replace(/^package\//, '')) };
    }) : releasePackages.map(entry => {
    const source = entry.id === 'core' ? '.package' : entry.directory;
    const [packed] = JSON.parse(npm(['pack', join(root, source), '--ignore-scripts', '--json', '--pack-destination', artifacts]));
    assert.equal(packed.name, entry.name);
    return { name: packed.name, filename: packed.filename,
      sha256: hash(readFileSync(join(artifacts, packed.filename))), files: packed.files.map(file => file.path) };
  });
  assert.deepEqual(packs.map(pack => pack.name).sort(), releasePackages.map(entry => entry.name).sort());
  const core = packs.find(pack => pack.name === 'marionette');
  assert(!core.files.some(path => /^(planning|benchmarks|test)\//.test(path)));
  assert.deepEqual(core.files.filter(path => path.startsWith('starter/')).sort(), [
    'starter/AGENTS.md', 'starter/README.md', 'starter/eslint.config.js', 'starter/gitignore',
    'starter/index.html', 'starter/package-lock.json', 'starter/package.json',
    'starter/src/board.js', 'starter/src/main.js', 'starter/src/style.css',
    'starter/test/board.test.js', 'starter/tsconfig.json',
  ]);
  for (const path of ['docs/agents.md', 'docs/packages/data.md', 'skills/marionette/SKILL.md', 'docs-symbols.json']) {
    assert(core.files.includes(path), `Missing packaged entrypoint: ${path}`);
  }
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: 'installed-docs-check', private: true, type: 'module' }));
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund',
    ...packs.map(pack => join(artifacts, pack.filename)), htmlCandidate().path, 'lit-html@3.3.3', 'eslint@10.11.0', 'typescript@6.0.3',
    '@converse/skeletor@4.0.3', 'backbone@1.6.1', '@types/backbone@1.4.23', 'jquery@4.0.0', '@types/jquery@4.0.1',
    'morphdom@2.7.8', 'xstate@5.33.2', 'jsdom@30.1.0']);

  report.renderer = htmlCandidate();
  const runtimeFixtures = ['esm-node/validate.mjs', 'cjs-node/validate.cjs',
    'data-package-esm/validate.mjs', 'data-package-cjs/validate.cjs', 'cjs-adapters/validate.cjs'];
  for (const fixture of runtimeFixtures) {
    const target = join(directory, fixture);
    mkdirSync(join(directory, fixture.split('/')[0]), { recursive: true });
    cpSync(join(root, 'test/fixtures', fixture), target);
    run(process.execPath, [target]);
  }

  const packageJson = run(process.execPath, ['-p', 'require.resolve(\'marionette/package.json\')']).trim();
  const packageRoot = join(directory, 'node_modules/marionette');
  assert.equal(packageJson, join(packageRoot, 'package.json'));
  const helper = join(packageRoot, 'skills/marionette/scripts/docs.mjs');
  const lookup = args => run(process.execPath, [helper, ...args]);
  const listed = JSON.parse(lookup(['--list']));
  const searched = JSON.parse(lookup(['--search', 'prepareStart']));
  assert(listed.pages.some(page => page.source === 'docs/packages/data.md'));
  const match = searched.results.find(result => result.source === 'docs/api/application.md');
  assert(match, 'Search did not find the Application contract');
  const section = lookup(['--section', match.id]);
  assert(section.includes('prepareStart'));
  const formkit = listed.pages.find(page => page.source === 'docs/packages/formkit.md');
  assert(formkit?.title.includes('@mnjs/formkit'), 'Keep the package name in the document search title');
  const formWorkflowId = 'docs/agents.md#build-a-form-with-mnjsformkit';
  for (const query of ['FormKit', '@mnjs/formkit']) {
    const { results } = JSON.parse(lookup(['--search', query]));
    const top = results.slice(0, 2);
    assert(top.some(result => result.id === formWorkflowId), query);
    assert(top.some(result => result.source === formkit.source), query);
    assert(lookup(['--section', results[0].id]).includes('node_modules/@mnjs/formkit/guide.md'));
  }
  const formWorkflow = lookup(['--section', formWorkflowId]);
  const readmePath = 'node_modules/@mnjs/formkit/readme.md';
  const pendingEdits = 'Observe captured commits and wait for pending edits';
  assert(formWorkflow.includes(readmePath));
  assert(formWorkflow.includes(pendingEdits));
  // Keep the published companion's peer range independent of the core candidate.
  const formkitDocs = join(directory, 'formkit-docs');
  mkdirSync(formkitDocs);
  npm(['install', '--prefix', formkitDocs, '--ignore-scripts', '--no-audit', '--no-fund', '--omit=peer', '@mnjs/formkit@0.2.0']);
  const readme = readFileSync(join(formkitDocs, readmePath), 'utf8');
  assert(readme.split(/\r?\n/).includes(`## ${pendingEdits}`), `Missing heading in ${readmePath}: ${pendingEdits}`);
  const uiSearch = JSON.parse(lookup(['--search', 'getUI']));
  assert.equal(uiSearch.results[0].heading, 'UI bindings');
  assert(lookup(['--section', uiSearch.results[0].id]).includes('NodeList'));
  const uiContract = lookup(['--section', 'docs/api/shared/view-bindings.md#ui-bindings']);
  assert(uiContract.includes('NodeList'));
  assert.equal(lookup(['--page', 'docs/api/shared/view-bindings.md', '--section', 'UI bindings']), uiContract);
  assert(lookup(['--page', 'docs/packages/data.md']).includes('Membership and ordering'));
  assert(lookup(['--page', 'docs/guides/migration.md']).includes('# Migrate from v4 to v5'));
  assert(lookup(['--page', 'docs/guides/testing.md']).includes('node --import'));
  assert(lookup(['--page', 'docs/guides/typescript.md']).includes('LifecycleContext'));
  const diagnostic = JSON.parse(lookup(['--diagnostic', 'MN0003'])).diagnostic;
  assert.equal(diagnostic.code, 'MN0003');
  assert(lookup(['--section', diagnostic.docsSection]).includes(diagnostic.remediation));
  const symbols = query => JSON.parse(lookup(['--symbol', query]));
  const detached = symbols('Region.detachView');
  assert.equal(detached.matches[0].entrypoint, 'marionette');
  assert(detached.matches[0].primarySections.includes('docs/api/region.md#empty-detach-reset-and-destroy'));
  assert(lookup(['--section', detached.matches[0].primarySections[0]]).includes('keeps the View alive'));
  for (const [query, entrypoint] of [['RegionInstance.detachView', 'marionette'], ['Model.set', '@mnjs/data'],
    ['bindEvents', '@mnjs/utils'], ['channel', '@mnjs/radio']]) {
    assert(symbols(query).matches.some(hit => hit.entrypoint === entrypoint), query);
  }
  const defaults = symbols('default').matches;
  assert.deepEqual(defaults.map(hit => hit.entrypoint).sort(), ['@mnjs/adapters/skeletor', '@mnjs/adapters/backbone',
    '@mnjs/adapters/dom/jquery', '@mnjs/adapters/xstate', '@mnjs/adapters/dom/morphdom', '@mnjs/adapters/dom/lit-html'].sort());
  assert.deepEqual(symbols('BackboneApi').matches, []);
  assert(symbols('listenTo').matches.length > 1);
  assert.deepEqual(symbols('MissingPublicSymbol').matches, []);
  assert.deepEqual(symbols('Model.save').matches, []);

  run(process.execPath, [join(root, 'test/docs/reference-examples.mjs'), directory]);
  const examples = JSON.parse(readFileSync(join(directory, 'reference-examples/report.json')));
  assert(examples.passed);
  run(process.execPath, [join(root, 'test/docs/consumer-tooling.mjs'), directory]);
  const tooling = JSON.parse(readFileSync(join(directory, 'consumer-tooling/report.json')));
  assert(tooling.passed);
  run(process.execPath, [join(root, 'test/docs/consumer-testing.mjs'), directory]);
  const testing = JSON.parse(readFileSync(join(directory, 'consumer-testing/report.json')));
  assert(testing.passed);
  run(process.execPath, [join(root, 'test/docs/consumer-typescript.mjs'), directory]);
  const typescriptGuide = JSON.parse(readFileSync(join(directory, 'consumer-typescript/report.json')));
  assert(typescriptGuide.passed);
  const quickStart = JSON.parse(run(process.execPath,
    [join(root, 'test/docs/quick-start.mjs'), packageRoot, artifacts]));
  assert(quickStart.passed);
  const manifest = JSON.parse(readFileSync(join(packageRoot, 'docs-manifest.json')));
  for (const item of [...manifest.pages, ...manifest.assets]) {
    assert.equal(hash(readFileSync(join(packageRoot, item.source))), item.sha256, item.source);
  }
  const allowedLitPages = new Set(['packages/html/guide.md', 'docs/packages/adapters.md', 'docs/guides/migration.md',
    'docs/readme.md', 'docs/api/providers/dom.md']);
  const rendererReferences = [];
  for (const { source } of [...manifest.pages, ...manifest.assets, { source: 'readme.md' }]) {
    if (!/\.(md|[cm]?[jt]s)$/.test(source)) { continue; }
    const text = readFileSync(join(packageRoot, source), 'utf8');
    const matches = text.split('\n').flatMap((line, index) =>
      /\bLit\b|lit-html|LitDomApi/.test(line) ? [{ line: index + 1, text: line }] : []);
    if (!matches.length) { continue; }
    assert(allowedLitPages.has(source),
      `Unexpected Lit guidance outside a separate integration: ${source}`);
    rendererReferences.push({ source, matches });
  }
  const skill = readFileSync(join(packageRoot, 'skills/marionette/SKILL.md'), 'utf8');
  assert(skill.includes('with `@mnjs/html`'));
  assert.equal(readFileSync(join(packageRoot, 'dist/agent-skill/SKILL.md'), 'utf8'), skill);
  report.guidanceScan = { scope: [...manifest.pages, ...manifest.assets].map(entry => entry.source),
    extra: ['readme.md', 'dist/agent-skill/SKILL.md'], rendererReferences,
    skillSha256: hash(skill), synchronizedSkillCopies: 2,
    limits: 'Installed Marionette package and its packaged renderer guide; plugin loader, renderer implementation and provenance are outside this scan.' };
  Object.assign(report, {
    passed: true, sourceRevision: manifest.sourceRevision, sourceDirty: manifest.sourceDirty,
    contentSha256: manifest.contentSha256, pages: manifest.pages.length, assets: manifest.assets.length,
    packages: packs.map(({ files, ...pack }) => pack),
    discovery: ['package resolution', 'list', 'search', 'section', 'page', 'diagnostic', 'symbol'],
    runtimeFixtures, consumerTooling: tooling, consumerTesting: testing, typescriptGuide, quickStart,
    examplesExecuted: examples.examples.filter(example => example.executed).length,
    typeFixtures: examples.typescript.contractFixtures, typescriptExamples: examples.typescript.examples,
    limits: 'Local tarballs, JSDOM recipes and quick-start production build; not registry publication, live website, browser interaction, or teaching effectiveness.',
  });
} catch (error) {
  report.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  const output = join(root, 'test/tmp/docs-installed');
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  rmSync(directory, { recursive: true, force: true });
  console.log(JSON.stringify(report, null, 2));
}

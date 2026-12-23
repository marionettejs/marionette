import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { fixture } from './fixture.mjs';
import { copyCoverageFixture } from '../tooling/coverage-fixture.mjs';

async function browserSetup(t) {
  const candidate = await fixture(t);
  const script = resolve(candidate.root, 'test/browser/global-setup.mjs');
  await copyCoverageFixture(resolve(import.meta.dirname, '../browser/global-setup.mjs'), script);
  await mkdir(resolve(candidate.root, 'test/docs'), { recursive: true });
  await mkdir(resolve(candidate.root, 'packages/html'), { recursive: true });
  await copyCoverageFixture(resolve(import.meta.dirname, '../docs/html-candidate.mjs'), resolve(candidate.root, 'test/docs/html-candidate.mjs'));
  const manifest = { name: '@mnjs/html', version: '0.1.0', exports: { '.': './index.js', './marionette': './marionette.js' } };
  const input = resolve(candidate.root, 'renderer/package');
  await mkdir(input, { recursive: true });
  const renderer = resolve(candidate.artifacts, 'html.tgz');
  async function packRenderer(overrides = {}) {
    await writeFile(resolve(input, 'package.json'), JSON.stringify({ ...manifest, ...overrides }));
    const packed = spawnSync('tar', ['-czf', renderer, '-C', resolve(input, '..'), 'package'], { encoding: 'utf8' });
    assert.equal(packed.status, 0, packed.stderr);
  }
  await packRenderer();
  await writeFile(resolve(candidate.root, 'config/docs-html.json'), JSON.stringify({
    version: manifest.version, integrity: `sha512-${createHash('sha512').update(await readFile(renderer)).digest('base64')}`,
  }));
  await writeFile(resolve(candidate.root, 'packages/html/package.json'), JSON.stringify({ ...manifest, version: '0.1.1' }));

  function run(environment = {}) {
    return spawnSync(process.execPath, ['--input-type=module', '--eval', `
      import setup from ${JSON.stringify(pathToFileURL(script).href)};
      const cleanup = await setup();
      await cleanup();
    `], {
      cwd: candidate.root, encoding: 'utf8', timeout: 30000,
      env: { ...process.env, MNJS_HTML_TARBALL: renderer, MARIONETTE_BROWSER_ARTIFACT_MANIFEST: resolve(candidate.artifacts, 'release-evidence.json'), ...environment },
    });
  }
  return { ...candidate, setup: run, packRenderer };
}

test('browser setup records exact supplied package identities and hashes', async t => {
  const candidate = await browserSetup(t);
  const result = candidate.setup();
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(await readFile(resolve(candidate.root, 'test/tmp/browser/candidate.json')));
  assert.equal(report.renderer.name, '@mnjs/html');
  assert.equal(report.renderer.version, '0.1.0');
  assert.equal(report.renderer.sha256, createHash('sha256').update(
    await readFile(resolve(candidate.artifacts, 'html.tgz'))).digest('hex'));
  assert.deepEqual({ source: report.source, packages: report.packages }, {
    source: candidate.evidence.source,
    packages: candidate.evidence.packages.map(({ manifest, ...entry }) => entry),
  });
});

test('a renderer override cannot substitute the checkout version or a repack of the published version', async t => {
  const candidate = await browserSetup(t);
  await candidate.packRenderer({ version: '0.1.1' });
  const checkout = candidate.setup();
  assert.equal(checkout.status, 1);
  assert.match(checkout.stderr, /Expected the pinned @mnjs\/html version/);
  await candidate.packRenderer({ description: 'repack' });
  const repack = candidate.setup();
  assert.equal(repack.status, 1);
  assert.match(repack.stderr, /Expected the published @mnjs\/html archive/);
});

test('browser setup rejects special and escaping filenames before reading a tarball', async t => {
  const candidate = await browserSetup(t);
  for (const file of ['.', '..', 'C:utils.tgz', 'utils.tgz:stream', '../utils.tgz', '\\utils.tgz']) {
    candidate.evidence.packages[0].tarball.file = file;
    await writeFile(resolve(candidate.artifacts, 'release-evidence.json'), JSON.stringify(candidate.evidence));
    const result = candidate.setup();
    assert.equal(result.status, 1, file);
    assert.match(result.stderr, /Browser artifact must be a tarball filename/);
  }
});


test('manifest-only browser setup requires an explicit renderer without npm', async t => {
  const candidate = await browserSetup(t);
  const result = candidate.setup({ npm_execpath: undefined, MNJS_HTML_TARBALL: undefined });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Supply MNJS_HTML_TARBALL with manifest-only browser setup/);
});

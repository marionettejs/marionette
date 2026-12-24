import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import { stageStarter } from '../../scripts/release/starter.mjs';

test('create pins this release, preserves the external lock and refuses existing or reserved names', async t => {
  const root = resolve(import.meta.dirname, '../..');
  const cwd = await mkdtemp(resolve(tmpdir(), 'create Ω '));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const bin = 'bin/marionette.mjs';
  await cp(resolve(root, bin), resolve(cwd, bin));
  const create = name => spawnSync(process.execPath, [bin, 'create', name], { cwd, encoding: 'utf8' });
  await stageStarter(root, cwd, '5.3.0');
  for (const name of ['../outside', 'con', 'lpt9', 'com1', 'aux', 'nul', 'prn']) {
    assert.match(create(name).stderr, /non-reserved/);
  }
  const result = create('my-app');
  assert.equal(result.status, 0, result.stderr);
  const read = file => readFile(resolve(cwd, 'my-app', file), 'utf8');
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const original = JSON.parse(await readFile(resolve(root, 'examples/starter/package-lock.json'), 'utf8'));
  assert.equal(pkg.name, 'my-app');
  assert.equal(lock.name, pkg.name);
  original.name = pkg.name;
  original.packages[''].name = pkg.name;
  for (const name of ['marionette', '@mnjs/utils', '@mnjs/data']) {
    original.packages[''].dependencies[name] = '5.3.0';
  }
  for (const name of ['marionette', '@mnjs/utils', '@mnjs/data', '@mnjs/radio']) {
    delete original.packages[`node_modules/${name}`];
  }
  assert.deepEqual(pkg.dependencies, original.packages[''].dependencies);
  assert.deepEqual(lock, original);
  await writeFile(resolve(cwd, 'my-app/src/main.js'), 'keep');
  assert.match(create('my-app').stderr, /EEXIST/);
  assert.equal(await read('src/main.js'), 'keep');
});

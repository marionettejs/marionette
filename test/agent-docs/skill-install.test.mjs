import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const bin = 'bin/marionette.mjs';
const loader = 'plugins/marionette/skills/marionette';
const read = file => readFileSync(file, 'utf8');
const write = (path, data) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
};

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'loader test '));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const cwd = join(home, 'my project Ω');
  const paths = ['.agents', '.claude'].map(dir => join(cwd, dir, 'skills/marionette'));
  write(join(cwd, 'package.json'), '{}');
  function run(status, args = ['skill'], dir = cwd, executable = join(root, bin)) {
    const result = spawnSync(process.execPath, [executable, ...args], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home },
    });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return result.stdout + result.stderr;
  }
  return { home, cwd, paths, run };
}

test('installs the loader before the framework, without project instructions or global writes', t => {
  const { home, cwd, paths, run } = fixture(t);
  write(join(cwd, 'AGENTS.md'), 'rules');
  run(0);
  for (const path of paths) {
    for (const file of ['SKILL.md', 'scripts/locate.mjs', 'agents/openai.yaml']) {
      assert.equal(read(join(path, file)), read(join(root, loader, file)));
    }
    const lookup = JSON.parse(run(0, ['--project', cwd], cwd, join(path, 'scripts/locate.mjs')));
    assert.deepEqual(lookup.packages, []);
    assert.match(lookup.guidance, /No installed/);
  }
  assert.equal(read(join(cwd, 'AGENTS.md')), 'rules');
  assert.equal(existsSync(join(cwd, 'CLAUDE.md')), false);
  assert.deepEqual(readdirSync(home), ['my project Ω']);
});

test('repeat preserves CRLF and timestamps, refresh requires an untouched managed copy', t => {
  const { home, cwd, paths, run } = fixture(t);
  const old = join(home, 'previous');
  cpSync(join(root, loader), join(old, loader), { recursive: true });
  write(join(old, loader, 'SKILL.md'), 'previous\n');
  write(join(old, bin), read(join(root, bin)));
  run(0, ['skill'], cwd, join(old, bin));
  const path = join(paths[0], 'SKILL.md');
  write(path, 'previous\r\n');
  const time = statSync(path).mtimeMs;
  assert.match(run(0, ['skill'], cwd, join(old, bin)), /unchanged/);
  assert.equal(statSync(path).mtimeMs, time);
  assert.match(run(1), /npx marionette@latest skill --refresh/);
  assert.equal(read(path), 'previous\r\n');
  const other = join(paths[1], 'SKILL.md');
  write(other, 'edited');
  assert.match(run(1, ['skill', '--refresh']), /Preserving/);
  assert.equal(read(path), 'previous\r\n');
  assert.equal(read(other), 'edited');
  write(other, 'previous\n');
  run(0, ['skill', '--refresh']);
  for (const dir of paths) { assert.equal(read(join(dir, 'SKILL.md')), read(join(root, loader, 'SKILL.md'))); }
  assert.match(run(0), /unchanged/);
});

test('unowned, extra and missing files stop both destinations even with refresh', t => {
  const { paths, run } = fixture(t);
  cpSync(join(root, loader), paths[1], { recursive: true });
  assert.match(run(1, ['skill', '--refresh']), /Preserving/);
  assert.equal(existsSync(paths[0]), false);
  rmSync(paths[1], { recursive: true });
  run(0);
  const note = join(paths[1], 'notes.txt');
  write(note, 'mine');
  assert.match(run(1, ['skill', '--refresh']), /Preserving/);
  assert.equal(read(note), 'mine');
  rmSync(note);
  rmSync(join(paths[0], 'scripts/locate.mjs'));
  assert.match(run(1), /Preserving/);
});

test('linked destinations stay with their owner', t => {
  const { home, cwd, paths, run } = fixture(t);
  const external = join(home, 'external');
  mkdirSync(external);
  symlinkSync(external, join(cwd, '.claude'), 'junction');
  assert.match(run(1), /directory/);
  assert.equal(existsSync(paths[0]), false);
  assert.deepEqual(readdirSync(external), []);
});

test('explicit root only, help and unknown arguments have no effects', t => {
  const { home, cwd, paths, run } = fixture(t);
  assert.match(run(0, ['skill', '--help']), /npx marionette@latest skill/);
  assert.match(run(1, ['skill', '--force']), /Usage/);
  assert.match(run(1, ['skill'], home), /home directory/);
  const app = join(cwd, 'apps/web');
  write(join(app, 'package.json'), '{}');
  write(join(cwd, 'package.json'), '{"workspaces":["apps/*"]}');
  assert.match(run(1, ['skill'], app), /workspace root/);
  assert.equal(existsSync(join(app, '.agents')), false);
  assert.equal(existsSync(paths[0]), false);
  run(0);
  assert.ok(existsSync(paths[1]));
});

test('refresh uses the previous inventory, including moved, removed and newly added files', t => {
  const { home, cwd, paths, run } = fixture(t);
  const previous = join(home, 'previous');
  const future = join(home, 'future');
  for (const release of [previous, future]) {
    cpSync(join(root, loader), join(release, loader), { recursive: true });
    write(join(release, bin), read(join(root, bin)));
  }
  write(join(previous, loader, 'notes/obsolete.md'), 'old\n');
  rmSync(join(previous, loader, 'agents'), { recursive: true });
  write(join(future, loader, 'examples/new.md'), 'new\n');
  run(0, ['skill'], cwd, join(previous, bin));
  const old = join(paths[1], 'notes/obsolete.md');
  write(old, 'changed');
  assert.match(run(1, ['skill', '--refresh'], cwd, join(future, bin)), /Preserving/);
  assert.equal(read(old), 'changed');
  write(old, 'old\r\n');
  run(0, ['skill', '--refresh'], cwd, join(future, bin));
  for (const path of paths) {
    assert.equal(existsSync(join(path, 'notes')), false);
    assert.equal(read(join(path, 'examples/new.md')), 'new\n');
    assert.ok(existsSync(join(path, 'agents/openai.yaml')));
  }
  assert.match(run(0, ['skill'], cwd, join(future, bin)), /unchanged/);
});

test('a shared Claude skills folder writes once and preserves its link and edits', t => {
  const { cwd, paths, run } = fixture(t);
  mkdirSync(dirname(paths[0]), { recursive: true });
  mkdirSync(join(cwd, '.claude'));
  const shared = dirname(paths[1]);
  symlinkSync(process.platform === 'win32' ? dirname(paths[0]) : '../.agents/skills', shared, 'junction');
  assert.equal(run(0).match(/install:/g).length, 1);
  assert.equal(read(join(paths[1], 'SKILL.md')), read(join(root, loader, 'SKILL.md')));
  assert.match(run(0, ['skill', '--refresh']), /unchanged/);
  write(join(paths[1], 'SKILL.md'), 'custom');
  assert.match(run(1, ['skill', '--refresh']), /Preserving/);
  assert.equal(read(join(paths[0], 'SKILL.md')), 'custom');
  assert.ok(lstatSync(shared).isSymbolicLink());
});

test('unrelated skill directory links and linked loader subdirectories are refused', t => {
  const { cwd, home, paths, run } = fixture(t);
  const external = join(home, 'external');
  mkdirSync(external);
  mkdirSync(join(cwd, '.claude'));
  const shared = dirname(paths[1]);
  symlinkSync(external, shared, 'junction');
  assert.match(run(1, ['skill', '--refresh']), /directory/);
  assert.equal(existsSync(paths[0]), false);
  rmSync(shared);
  run(0);
  const scripts = join(paths[0], 'scripts');
  rmSync(scripts, { recursive: true });
  symlinkSync(external, scripts, 'junction');
  assert.match(run(1, ['skill', '--refresh']), /Preserving/);
  assert.deepEqual(readdirSync(external), []);
});

test('refresh restores a managed copy that changes after its safety check', t => {
  const { home, cwd, paths, run } = fixture(t);
  const previous = join(home, 'previous');
  cpSync(join(root, loader), join(previous, loader), { recursive: true });
  write(join(previous, loader, 'SKILL.md'), 'previous\n');
  write(join(previous, bin), read(join(root, bin)));
  run(0, ['skill'], cwd, join(previous, bin));
  const note = join(paths[0], 'notes.txt');
  // Change the copy while its replacement is staged, before it moves aside.
  const preload = `import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const { cpSync } = fs;
    fs.cpSync = (...args) => { cpSync(...args); fs.writeFileSync(${JSON.stringify(note)}, 'mine'); };
    syncBuiltinESMExports();`;
  const url = `data:text/javascript,${encodeURIComponent(preload)}`;
  assert.match(run(1, [url, join(root, bin), 'skill', '--refresh'], cwd, '--import'), /changed during refresh/);
  assert.equal(read(note), 'mine');
  for (const path of paths) {
    assert.equal(read(join(path, 'SKILL.md')), 'previous\n');
    assert.deepEqual(readdirSync(dirname(path)), ['marionette']);
  }
});

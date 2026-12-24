#!/usr/bin/env node
import { hash } from 'node:crypto';
import {
  cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const command = 'npx marionette@latest skill';
const usage = `Usage: ${command} [--refresh] (run at the repository root)
       npx marionette@latest create <name>`;
const source = resolve(import.meta.dirname, '../plugins/marionette/skills/marionette');
const receipt = '.marionette-loader.sha256';
const inspect = path => lstatSync(path, { throwIfNoEntry: false });
const text = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');

function checkRoot() {
  if (realpathSync('.') === realpathSync(homedir())) { throw new Error('Choose a project outside the home directory root.'); }
  const marker = dir => inspect(join(dir, '.git')) || inspect(join(dir, 'pnpm-workspace.yaml'));
  if (marker('.')) { return; }
  if (!inspect('package.json')) { throw new Error(usage); }
  for (let dir = resolve('..'); ; dir = dirname(dir)) {
    const manifest = join(dir, 'package.json');
    if (marker(dir) || (inspect(manifest)?.isFile() && JSON.parse(text(manifest))?.workspaces)) {
      throw new Error(`Run from the repository or workspace root: ${dir}`);
    }
    if (dir === dirname(dir)) { break; }
  }
}

// Hash names, empty directories and CRLF-normalized contents in a stable order.
// The receipt never supplies paths. Derive the old inventory from disk.
function checksum(root) {
  function tree(dir) {
    return readdirSync(dir).sort().map(name => {
      const path = join(dir, name);
      const entry = lstatSync(path);
      if (entry.isDirectory()) { return [name, tree(path)]; }
      if (!entry.isFile()) { throw new Error(`Preserving link or special file at ${path}.`); }
      if (dir === root && name === receipt) { return null; }
      return [name, readFileSync(path, 'latin1').replaceAll('\r\n', '\n')];
    }).filter(Boolean);
  }
  return hash('sha256', JSON.stringify(tree(root))) + '\n';
}

function managedChecksum(target) {
  const stamp = join(target, receipt);
  const current = inspect(target)?.isDirectory() && inspect(stamp)?.isFile() && text(stamp);
  return current && current === checksum(target) ? current : null;
}

function plan(client, expected, refresh) {
  const folder = join(client, 'skills');
  const target = join(folder, 'marionette');
  for (const path of [client, folder, target]) {
    const entry = inspect(path);
    if (!entry) { return { target, action: 'install' }; }
    if (entry.isDirectory()) { continue; }
    // Only the direct alias of the already checked .agents folder. Never write through it.
    if (path === folder && client === '.claude' && entry.isSymbolicLink() &&
        resolve(client, readlinkSync(path)) === resolve('.agents/skills')) { return null; }
    throw new Error(`Expected a project directory at ${path}. Leave links with their owner.`);
  }
  const current = managedChecksum(target);
  if (!current) {
    throw new Error(`Preserving ${target}. Review edits or a manual skill copy and move it aside before installing.`);
  }
  if (current === expected) { return { target, action: 'unchanged' }; }
  if (!refresh) { throw new Error(`Loader differs at ${target}. Run ${command} --refresh to update it.`); }
  return { target, action: 'refresh', current };
}

function install({ target, action, current }, expected) {
  const parent = dirname(target);
  mkdirSync(parent, { recursive: true });
  const stage = mkdtempSync(join(parent, '.marionette-'));
  const next = join(stage, 'next');
  const old = join(stage, 'old');
  try {
    // Avoid the Node 22 Windows fast path for non-ASCII paths (nodejs/node#61878).
    cpSync(source, next, { recursive: true, filter: () => true });
    writeFileSync(join(next, receipt), expected, { flag: 'wx' });
    if (action === 'refresh') { renameSync(target, old); }
    try {
      if (action === 'refresh' && managedChecksum(old) !== current) {
        throw new Error(`Preserving ${target}. The loader changed during refresh.`);
      }
      renameSync(next, target);
    } catch (error) {
      if (action === 'refresh') { renameSync(old, target); }
      throw error;
    }
    rmSync(stage, { recursive: true });
  } catch (error) {
    if (!inspect(old)) { rmSync(stage, { recursive: true, force: true }); }
    throw error;
  }
}

function create(name) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name)) {
    throw new Error('Use a non-reserved name with lowercase letters, numbers and hyphens.');
  }
  const starter = resolve(import.meta.dirname, '../starter');
  mkdirSync(name); // Refuses any existing file, link or directory.
  for (const file of readdirSync(starter)) {
    const from = join(starter, file);
    const to = join(name, file === 'gitignore' ? '.gitignore' : file);
    if (file === 'package.json' || file === 'package-lock.json') {
      const json = JSON.parse(text(from));
      json.name = name;
      if (json.packages) { json.packages[''].name = name; }
      writeFileSync(to, `${JSON.stringify(json, null, 2)}\n`, { flag: 'wx' });
    } else {
      cpSync(from, to, { recursive: true, force: false, errorOnExist: true, filter: () => true });
    }
  }
  console.log(`Created ${name}. Next:\n  cd ${name}\n  npm install\n  npm run check\n  npm run dev`);
}

function main(args) {
  if (['--help', 'skill --help', 'create --help'].includes(args.join(' '))) { console.log(usage); return; }
  if (args[0] === 'create' && args.length === 2) { create(args[1]); return; }
  if (args[0] !== 'skill' || args.length > 2 || (args.length === 2 && args[1] !== '--refresh')) {
    throw new Error(usage);
  }
  checkRoot();
  const expected = checksum(source);
  const plans = ['.agents', '.claude'].map(client => plan(client, expected, args[1] === '--refresh'));
  for (const item of plans.filter(Boolean)) {
    if (item.action !== 'unchanged') { install(item, expected); }
    console.log(`${item.action}: ${item.target}`);
  }
  console.log('Use $marionette in Codex or /marionette in Claude Code. Point it at the application directory.');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`marionette: ${error.message}`);
  process.exitCode = 1;
}

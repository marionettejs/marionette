import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import renderer from '../../config/docs-html.json' with { type: 'json' };
import { releasePackages } from '../../scripts/release/packages.mjs';
import { artifactSetupCommand } from './quick-start.mjs';

const root = resolve(import.meta.dirname, '../..');
const version = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version;
const packages = releasePackages.map(pkg => ({ name: pkg.name, version,
  file: `${pkg.name.replace(/^@/, '').replace('/', '-')}-${version}.tgz` }));
packages.push({ name: '@mnjs/html', version: renderer.version, file: `mnjs-html-${renderer.version}.tgz` });
const docs = readFileSync(resolve(root, 'docs/quick-start.md'), 'utf8');
const project = docs.split('## Create the project\n')[1]?.split('\n## ')[0];
const setupBlock = project?.match(/```sh\n([\s\S]*?)```/);
assert.ok(setupBlock, 'Quick start Create the project requires a sh setup block');
const setup = setupBlock[1];

test('quick-start certification replaces exact release npm specs with supplied artifact bytes', () => {
  const command = artifactSetupCommand(setup, packages);
  for (const pkg of packages.filter(value => !['@mnjs/data', '@mnjs/adapters'].includes(value.name))) {
    assert(command.includes(`'../marionette-v5-artifacts/${pkg.file}'`), pkg.name);
    assert(!command.includes(`${pkg.name}@${pkg.version}`), pkg.name);
  }
  assert(!command.includes('lit-html'));
  assert(!command.includes('@mnjs/adapters@'));
  assert.match(command, /^npm install --ignore-scripts --save-dev vite@8$/m);
  assert(!command.includes('mnjs-data-'));
  assert(!docs.includes('MNJS_HTML_TARBALL'));
  assert(docs.includes('independently versioned from core'));
  const data = readFileSync(resolve(root, 'docs/integrations/setup.md'), 'utf8');
  assert(data.includes(`npm install --ignore-scripts --save-exact @mnjs/data@${version}`));
});

test('certification rejects missing, repeated and mismatched release npm specs', () => {
  const htmlSpec = `@mnjs/html@${renderer.version}`;
  assert.throws(() => artifactSetupCommand(setup.replace(htmlSpec, `${htmlSpec}-next`), packages), /Quick start must pin/);
  const spec = `marionette@${version}`;
  for (const command of [setup.replace(spec, 'marionette@latest'), setup.replace(spec, ''),
    setup.replace(spec, `${spec} ${spec}`)]) {
    assert.throws(() => artifactSetupCommand(command, packages), /Quick start must pin/);
  }
  assert.throws(() => artifactSetupCommand(setup, packages.filter(pkg => pkg.name !== 'marionette')),
    /One candidate artifact required/);
  assert.throws(() => artifactSetupCommand(`${setup}\nnpm install @mnjs/data@${version}`, packages),
    /keeps observable data optional/);
});

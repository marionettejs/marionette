import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import renderer from '../../config/docs-html.json' with { type: 'json' };

// Verify examples against the independently published renderer, not a rebuilt
// checkout candidate. Runtime candidate checks belong to the HTML workflow.
const root = resolve(import.meta.dirname, '../..');
const output = resolve(root, 'packages/html/artifacts');
const npm = process.env.npm_execpath;
assert(npm, 'Run through npm run docs:prepare-html');
mkdirSync(output, { recursive: true });
const packed = JSON.parse(execFileSync(process.execPath, [npm, 'pack', `@mnjs/html@${renderer.version}`, '--json', '--ignore-scripts',
  '--pack-destination', output], { cwd: root, encoding: 'utf8' }));
assert.equal(packed.length, 1);
assert.equal(packed[0].name, '@mnjs/html');
assert.equal(packed[0].version, renderer.version);
assert.equal(packed[0].integrity, renderer.integrity);
console.log(`Prepared documentation renderer: ${resolve(output, packed[0].filename)}`);

import assert from 'node:assert/strict';
import { readTarFile } from '../../scripts/release/archive.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import renderer from '../../config/docs-html.json' with { type: 'json' };

// An override may change the location, never the published renderer identity.
export function htmlCandidate() {
  const file = `mnjs-html-${renderer.version}.tgz`;
  const path = resolve(process.env.MNJS_HTML_TARBALL || fileURLToPath(new URL(`../../packages/html/artifacts/${file}`, import.meta.url)));
  const bytes = readFileSync(path);
  const manifest = JSON.parse(readTarFile(bytes, 'package/package.json', { gzip: true }));
  assert.equal(manifest.name, '@mnjs/html');
  assert.equal(manifest.version, renderer.version, 'Expected the pinned @mnjs/html version');
  assert(manifest.exports['.'] && manifest.exports['./marionette']);
  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  assert.equal(integrity, renderer.integrity, 'Expected the published @mnjs/html archive');
  return { path, name: manifest.name, version: manifest.version, file, integrity,
    sha256: createHash('sha256').update(bytes).digest('hex') };
}

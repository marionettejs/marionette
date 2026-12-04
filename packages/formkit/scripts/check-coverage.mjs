import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import config from '../rollup.config.mjs';
const root = new URL('../', import.meta.url);
await rm(new URL('coverage/graph-result.json', root), { force: true });
const source = fileURLToPath(new URL('src/', root));
const bundle = await rollup(config);
let required;
try { required = bundle.watchFiles.filter(file => file.startsWith(source)); } finally { await bundle.close(); }
const summary = JSON.parse(await readFile(new URL('coverage/coverage-summary.json', root), 'utf8'));
assert(required.length > 0, 'Runtime coverage inventory must not be empty');
for (const file of required) {
  assert(Object.hasOwn(summary, file), `Missing runtime coverage: ${file}`);
  assert(summary[file].lines.total === 0 || summary[file].lines.covered > 0, `Runtime module was never executed: ${file}`);
}
for (const name of ['statements', 'branches', 'functions', 'lines']) {
  assert(summary.total[name].total > 0, `Empty runtime ${name} coverage`);
}
const result = { passed: true, requiredRuntimeFiles: required, totals: summary.total };
await writeFile(new URL('coverage/graph-result.json', root), `${JSON.stringify(result, null, 2)}\n`);
console.log(`Verified coverage includes all ${required.length} runtime modules and executes each module with executable lines.`);

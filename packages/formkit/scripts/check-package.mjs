import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, symlink, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, parse, resolve, sep } from 'node:path';
import ts from 'typescript';
import { rollup } from 'rollup';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
await rm(join(root, 'test/tmp/package-result.json'), { force: true });
const require = createRequire(import.meta.url);
const profile = JSON.parse(await readFile(new URL('../../../config/release-profile.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
assert.equal(manifest.devDependencies.playwright, profile.browsers.playwright.version, 'Package browser tooling must match the release profile');
for (const [name, target] of Object.entries(manifest.exports)) {
  const paths = typeof target === 'string' ? [target] : [target.import?.types, target.import?.default, target.require?.types, target.require?.default];
  for (const path of paths.filter(Boolean)) {assert.ok(existsSync(join(root, path)), `Build before package verification: missing ${name} -> ${path}`);}
}
await mkdir(join(root, 'test/tmp'), { recursive: true });
const temporary = await mkdtemp(join(root, 'test/tmp/packed-'));
const output = execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temporary], { cwd: root, encoding: 'utf8' });
const [packed] = JSON.parse(output);
const allowedRootFiles = new Set(['package.json', 'readme.md', 'guide.md', 'license.txt', 'LICENSE.formkit']);
const shipped = new Set(packed.files.map(({ path }) => path));
for (const name of allowedRootFiles) {
  assert.ok(shipped.has(name), `Missing release artifact: ${name}`);
}
for (const name of shipped) {
  assert.ok(allowedRootFiles.has(name) || /^dist\//.test(name), `Unexpected published artifact: ${name}`);
}
for (const { path } of packed.files) {
  assert.ok(!/^(?:src|types|test|scripts|experiments|node_modules)\//.test(path), `Unexpected published development file: ${path}`);
  assert.ok(!/@formkit\/pro|(?:^|\/)\.env(?:\.|$)/.test(path), `Unexpected private artifact: ${path}`);
}
const consumer = join(temporary, 'consumer');
const installed = join(consumer, 'node_modules/@mnjs/formkit');
await mkdir(installed, { recursive: true });
execFileSync('tar', ['-xzf', join(temporary, packed.filename), '--directory', installed, '--strip-components=1']);
for (const name of ['readme.md', 'guide.md']) {
  const contents = await readFile(join(installed, name), 'utf8');
  assert.equal(contents, await readFile(join(root, name), 'utf8'), `Packed documentation differs from its source: ${name}`);
  assert.doesNotMatch(contents, /\b\d+ tokens truncated\b/, `Incomplete shipped documentation: ${name}`);
}

const declared = new Set([...Object.keys(manifest.dependencies), ...Object.keys(manifest.peerDependencies)]);
for (const { path } of packed.files) {
  if (!/\.(?:js|cjs)$/.test(path)) {continue;}
  const file = join(installed, path);
  const source = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const specifiers = [];
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {specifiers.push(node.moduleSpecifier.text);}
    if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {specifiers.push(node.arguments[0].text);}
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const specifier of specifiers) {
    if (specifier.startsWith('.')) {
      const target = resolve(dirname(file), specifier);
      assert.ok(target.startsWith(installed + sep) && existsSync(target), `Artifact import escapes or is missing: ${path} -> ${specifier}`);
    } else {
      const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
      assert.ok(declared.has(name), `Undeclared artifact dependency: ${path} -> ${specifier}`);
    }
  }
}

// Reuse locally installed open-source dependencies without registry access.
async function dependencyRoot(name) {
  let path = dirname(require.resolve(name));
  for (;;) {
    try { if (JSON.parse(await readFile(join(path, 'package.json'), 'utf8')).name === name) {return path;} } catch (error) { if (error.code !== 'ENOENT') {throw error;} }
    const parent = dirname(path); if (parent === path || path === parse(path).root) {throw new Error(`Cannot locate installed dependency ${name}`);}
    path = parent;
  }
}
for (const name of [...Object.keys(manifest.dependencies), 'marionette', 'jsdom']) {
  const destination = join(consumer, 'node_modules', name);
  await mkdir(dirname(destination), { recursive: true });
  await symlink(await dependencyRoot(name), destination, 'dir');
}
await writeFile(join(consumer, 'package.json'), '{"name":"formkit-packed-consumer","private":true,"type":"module"}\n');
await writeFile(join(consumer, 'native-form-consumer.mjs'), await readFile(join(root, 'test/fixtures/native-form-consumer.mjs')));
const fixture = await readFile(join(root, 'test/fixtures/packed-consumer.mjs'), 'utf8');
await writeFile(join(consumer, 'consumer.mjs'), fixture);
const behavior = execFileSync(process.execPath, ['consumer.mjs'], { cwd: consumer, encoding: 'utf8' });
await writeFile(join(consumer, 'mixed-format-config.mjs'), await readFile(join(root, 'test/fixtures/mixed-format-config.mjs')));
const mixedFormatConfig = execFileSync(process.execPath, ['mixed-format-config.mjs'], { cwd: consumer, encoding: 'utf8' });
await writeFile(join(consumer, 'expanded-packed-contract.mjs'), await readFile(join(root, 'test/fixtures/expanded-packed-contract.mjs')));
const expandedBehavior = execFileSync(process.execPath, ['expanded-packed-contract.mjs'], { cwd: consumer, encoding: 'utf8' });
for (const file of ['esm.mts', 'cjs.cts', 'expanded-packed-contract.mts', 'expanded-packed-contract.cts', 'tsconfig.json']) {
  await writeFile(join(consumer, file), await readFile(join(root, 'test/types', file)));
}
execFileSync(process.execPath, [join(await dependencyRoot('typescript'), 'bin/tsc'), '-p', 'tsconfig.json'], { cwd: consumer, stdio: 'inherit' });
async function bundlePackedConsumer(names) {
  const entry = '\0packed-formkit-consumer';
  const bundle = await rollup({
    input: entry,
    external: id => id === 'marionette' || id.startsWith('@formkit/'),
    plugins: [{
      name: 'packed-formkit-consumer',
      resolveId(id) {
        if (id === entry) {return entry;}
        if (id === manifest.name) {return join(installed, manifest.exports['.'].import.default);}
      },
      load(id) {
        if (id === entry) {return `import { ${names.join(', ')} } from ${JSON.stringify(manifest.name)}; export { ${names.join(', ')} };`;}
      },
    }],
  });
  try {
    const { output: chunks } = await bundle.generate({ format: 'es' });
    return chunks.filter(file => file.type === 'chunk').map(file => file.code).join('\n');
  } finally {await bundle.close();}
}
const nativeNames = ['attachFormKit', 'prepareFormKitScope', 'formOptionsForScope'];
const nativeConsumer = await bundlePackedConsumer(nativeNames);
for (const name of nativeNames) {assert.match(nativeConsumer, new RegExp(`\\b${name}\\b`));}

const packedEntry = pathToFileURL(join(installed, 'dist/index.js')).href;
const runtimeGuards = execFileSync(process.execPath, [join(root, 'scripts/check-runtime-regressions.mjs')], {
  cwd: root, encoding: 'utf8', env: { ...process.env, FORMKIT_SCOPE_ENTRY: packedEntry, FORMKIT_LIFETIME_ENTRY: packedEntry },
});
const report = {
  runtimeRegressionGuards: JSON.parse(runtimeGuards.trim()),
  passed: true, package: manifest.name, version: manifest.version,
  tarball: join(temporary, packed.filename), integrity: packed.integrity,
  files: packed.files.map(({ path }) => path),
  behavior: JSON.parse(behavior.trim()), mixedFormatConfig: JSON.parse(mixedFormatConfig.trim()), expandedBehavior: JSON.parse(expandedBehavior.trim()), artifactImportGraph: 'contained relative imports and declared external dependencies', typeConsumers: ['NodeNext ESM .mts', 'NodeNext CommonJS .cts'],
  expandedTypeConsumers: ['NodeNext ESM positive/negative/any guards .mts', 'NodeNext CommonJS positive/negative/any guards .cts'],
  notes: ['Tarball installed by extraction into an isolated consumer; external dependencies reused read-only.', 'No registry publication or installation was performed.']
};
await writeFile(join(root, 'test/tmp/package-result.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

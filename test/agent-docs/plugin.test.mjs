import assert from 'node:assert/strict';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pluginRoot = resolve(repository, 'plugins/marionette');
const canonicalSkill = resolve(repository, 'skills/marionette');
const pluginSkill = resolve(pluginRoot, 'skills/marionette');

const json = async path => JSON.parse(await readFile(path, 'utf8'));

async function files(root, directory = '') {
  const entries = await readdir(resolve(root, directory), { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    if (entry.name === '.DS_Store') { continue; }
    const path = [directory, entry.name].filter(Boolean).join('/');
    if (entry.isDirectory()) {
      paths.push(...await files(root, path));
    } else {
      paths.push(path);
    }
  }
  return paths.sort();
}

test('Marionette plugin bundles its skill and documentation MCP', async() => {
  const manifest = await json(resolve(pluginRoot, 'plugin.json'));
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.equal(manifest.name, 'marionette');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.extensions['com.openai'].interface.developerName, 'Marionette.js');
  assert.deepEqual(manifest.extensions['com.openai'].interface.capabilities, ['Read']);

  const mcp = await json(resolve(pluginRoot, 'mcp.json'));
  assert.equal(mcp.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  assert.deepEqual(mcp.mcpServers['marionette-docs'], {
    type: 'streamable-http',
    url: 'https://mcp.marionettejs.com/mcp',
  });

  const canonicalFiles = await files(canonicalSkill);
  assert.deepEqual(await files(pluginSkill), ['SKILL.md', 'agents/openai.yaml', 'scripts/locate.mjs']);

  const resources = await json(resolve(repository, 'docs-site/resources.json'));
  assert.deepEqual(
    resources.filter(path => path.startsWith('skills/marionette/')).sort(),
    canonicalFiles.map(path => `skills/marionette/${path}`),
    'Documentation resources must include the complete canonical skill tree',
  );

  const navigation = await json(resolve(repository, 'docs-site/navigation.json'));
  assert.ok(navigation.some(page => new URL(manifest.homepage).pathname === `/${page.route}/`),
    'Plugin homepage must resolve to a published documentation route');
});

test('plugin branding ships square icons and preserves the Marionette artwork', async() => {
  const manifest = await json(resolve(pluginRoot, 'plugin.json'));
  const presentation = manifest.extensions['com.openai'].interface;
  // Public plugin listing metadata, separate from skill agents/openai.yaml:
  // https://developers.openai.com/plugins/deploy/submission#listing-metadata
  assert.ok(presentation.shortDescription.length <= 30);
  const path = presentation.logo;
  assert.match(path, /^\.\/assets\/[^/]+\.svg$/, 'Logo must be bundled under assets');
  assert.equal(presentation.composerIcon, path, 'Both surfaces use the same artwork');
  const svg = await readFile(resolve(pluginRoot, path), 'utf8');
  assert.ok(Buffer.byteLength(svg) <= 5 * 1024 * 1024);
  const root = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document.documentElement;
  const original = new JSDOM(await readFile(resolve(repository, 'marionette-mark.svg'), 'utf8'), {
    contentType: 'image/svg+xml',
  }).window.document.documentElement;
  const dimension = name => {
    assert.ok(root.hasAttribute(name), `SVG must declare ${name}`);
    return Number(root.getAttribute(name));
  };
  const width = dimension('width');
  assert.ok(Number.isFinite(width) && width >= 48);
  assert.equal(width, dimension('height'), 'Icon must be square');
  const viewBox = root.getAttribute('viewBox').split(/\s+/).map(Number);
  const originalBox = original.getAttribute('viewBox').split(/\s+/).map(Number);
  assert.equal(viewBox.length, 4);
  assert.ok(viewBox.every(Number.isFinite));
  assert.equal(viewBox[2], viewBox[3], 'Use a square canvas');
  assert.ok(viewBox[2] >= originalBox[2] && viewBox[3] >= originalBox[3], 'Keep the original canvas visible');
  assert.deepEqual([viewBox[0] + viewBox[2] / 2, viewBox[1] + viewBox[3] / 2],
    [originalBox[0] + originalBox[2] / 2, originalBox[1] + originalBox[3] / 2], 'Center the original canvas');
  const artwork = element => [...element.querySelectorAll('path')].map(node => ({
    d: node.getAttribute('d'), fill: node.getAttribute('fill'),
  }));
  assert.ok(artwork(original).length > 0);
  assert.deepEqual(artwork(root), artwork(original), 'Keep the original paths and crimson colors');
  const tile = root.querySelector('rect');
  assert.ok(tile, 'Include a light tile for dark themes');
  assert.ok(['#fff', '#ffffff', 'white'].includes(tile.getAttribute('fill').toLowerCase()));
  assert.deepEqual(['x', 'y', 'width', 'height'].map(name => Number(tile.getAttribute(name) || 0)), viewBox,
    'Tile must cover the canvas');
  assert.ok([...root.children].indexOf(tile) < [...root.children].indexOf(root.querySelector('path')),
    'Draw the light tile before the artwork');
});

test('repository marketplace exposes the Marionette plugin', async() => {
  const marketplace = await json(resolve(repository, '.agents/plugins/marketplace.json'));
  assert.equal(marketplace.name, 'marionettejs');
  assert.deepEqual(marketplace.plugins, [{
    name: 'marionette',
    source: { source: 'local', path: './plugins/marionette' },
    policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
    category: 'Developer Tools',
  }]);
});

test('Claude Code and Cursor marketplace manifests share the portable plugin', async() => {
  const portable = await json(resolve(pluginRoot, 'plugin.json'));
  const claude = await json(resolve(pluginRoot, '.claude-plugin/plugin.json'));
  assert.equal(claude.name, portable.name);
  assert.equal(claude.version, portable.version, 'Plugin manifests share their independent version');
  assert.equal(claude.description, portable.description);
  assert.equal(claude.author.name, portable.author.name);

  const claudeMcp = await json(resolve(pluginRoot, '.mcp.json'));
  const portableMcp = await json(resolve(pluginRoot, 'mcp.json'));
  assert.deepEqual(claudeMcp.mcpServers['marionette-docs'], {
    type: 'http',
    url: portableMcp.mcpServers['marionette-docs'].url,
  });

  const expectedMarketplace = {
    name: 'marionettejs',
    owner: { name: portable.author.name },
    plugins: [{
      name: portable.name,
      source: './plugins/marionette',
      description: portable.description,
    }],
  };
  for (const path of ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json']) {
    assert.deepEqual(await json(resolve(repository, path)), expectedMarketplace,
      `${path} must point to the shared plugin`);
  }
});

test('plugin loader selects installed guidance without importing application code', async t => {
  const { mkdtemp, mkdir, rename, rm, writeFile, symlink } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const root = await realpath(await mkdtemp(resolve(tmpdir(), 'marionette-plugin-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = resolve(root, 'app');
  const store = resolve(root, 'store/marionette');
  await mkdir(resolve(app, 'src/feature'), { recursive: true });
  await mkdir(resolve(app, 'node_modules'), { recursive: true });
  await mkdir(resolve(store, 'skills/marionette'), { recursive: true });
  await writeFile(resolve(store, 'package.json'), JSON.stringify({ name: 'marionette', version: '5.0.0-rc.2', main: 'explode.js' }));
  await writeFile(resolve(store, 'explode.js'), 'throw new Error("must not import");');
  await writeFile(resolve(store, 'skills/marionette/SKILL.md'), 'Instructions from installed release');
  await symlink(store, resolve(app, 'node_modules/marionette'), 'dir');
  const run = (...args) => spawnSync(process.execPath, [resolve(pluginSkill, 'scripts/locate.mjs'), ...args], {
    cwd: resolve(app, 'src/feature'), encoding: 'utf8',
  });
  const installed = run();
  assert.equal(installed.status, 0, installed.stderr);
  const selected = JSON.parse(installed.stdout).packages[0];
  assert.equal(selected.packageVersion, '5.0.0-rc.2');
  assert.equal(await readFile(selected.skillPath, 'utf8'), 'Instructions from installed release');
  assert.deepEqual(JSON.parse(run('--package-root', store).stdout).packages, [selected]);
  assert.deepEqual(JSON.parse(run('--package-root', store).stdout).companionPackages, []);
  const legacy = resolve(app, 'node_modules/backbone.marionette');
  await mkdir(legacy);
  await writeFile(resolve(legacy, 'package.json'), JSON.stringify({ name: 'backbone.marionette', version: '4.1.3' }));
  assert.deepEqual(JSON.parse(run().stdout).packages.map(item => item.packageName).sort(), ['backbone.marionette', 'marionette']);
  await rm(resolve(app, 'node_modules/marionette'));
  const v4 = JSON.parse(run().stdout).packages[0];
  assert.equal(v4.packageName, 'backbone.marionette');
  assert.match(v4.guidance, /v4 contracts/);
  assert.equal(v4.skillPath, undefined);
  await writeFile(resolve(legacy, 'package.json'), JSON.stringify({ name: 'backbone.marionette', version: '3.5.1' }));
  assert.match(JSON.parse(run().stdout).packages[0].guidance, /3.5.1/);
  assert.doesNotMatch(JSON.parse(run().stdout).packages[0].guidance, /Use the installed v4 contracts/);
  await rm(legacy, { recursive: true });
  assert.deepEqual(JSON.parse(run().stdout).packages, []);

  const skill = resolve(store, 'skills/marionette/SKILL.md');
  const internal = resolve(store, 'instructions.md');
  await rename(skill, internal);
  await symlink(internal, skill);
  const linked = JSON.parse(run('--package-root', store).stdout).packages[0];
  assert.equal(linked.skillPath, skill, 'Keep scripts/docs.mjs next to the skill entry');
  assert.equal(await realpath(linked.skillPath), internal);

  await rm(skill);
  const sibling = resolve(root, 'store/marionette-other.md');
  await writeFile(sibling, 'Other fixture');
  await symlink(sibling, skill);
  const rejected = run('--package-root', store);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /escapes package root/);
  assert.equal(rejected.stdout, '');

  await rm(resolve(store, 'skills'), { recursive: true });
  assert.match(JSON.parse(run('--package-root', store).stdout).packages[0].guidance, /No packaged skill/);
  assert.equal(run('--unknown', store).status, 1);
});

test('plugin loader discovers installed companion contracts without runtime imports', async t => {
  const { mkdtemp, mkdir, rm, writeFile, symlink } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const root = await realpath(await mkdtemp(resolve(tmpdir(), 'marionette-companions-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = resolve(root, 'app');
  await mkdir(resolve(app, 'node_modules/@mnjs'), { recursive: true });
  await mkdir(resolve(app, 'src/feature'), { recursive: true });
  const run = () => {
    const result = spawnSync(process.execPath, [resolve(pluginSkill, 'scripts/locate.mjs')], {
      cwd: resolve(app, 'src/feature'), encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.deepEqual(run().companionPackages, []);
  const specs = [
    { name: '@mnjs/html', version: '1.0.0', documentNames: ['guide.md', 'LIT_DIFFERENCES.md'] },
    { name: '@mnjs/router', version: '0.1.0', documentNames: ['readme.md', 'DESIGN.md'] },
    { name: '@mnjs/formkit', version: '0.2.0', documentNames: ['guide.md', 'readme.md'] },
    { name: '@mnjs/test', version: '1.0.0', documentNames: ['guide.md', 'readme.md'] },
  ];
  for (const { name, version, documentNames } of specs) {
    const packageRoot = resolve(root, 'store', name);
    await mkdir(packageRoot, { recursive: true });
    await writeFile(resolve(packageRoot, 'package.json'), JSON.stringify({
      name, version, exports: { '.': './explode.js', './package.json': './package.json' },
    }));
    await writeFile(resolve(packageRoot, 'explode.js'), 'throw new Error("must not import companion runtime");');
    for (const file of documentNames) { await writeFile(resolve(packageRoot, file), `${name} ${version}: ${file}`); }
    await symlink(packageRoot, resolve(app, 'node_modules', name), 'dir');
  }
  const result = run();
  assert.deepEqual(result.packages, [], 'Companions must not masquerade as a core package');
  for (const [index, { name, version, documentNames }] of specs.entries()) {
    const companion = result.companionPackages[index];
    const packageRoot = resolve(root, 'store', name);
    assert.deepEqual(companion, { packageName: name, packageVersion: version, packageRoot,
      documentation: documentNames.map(file => resolve(packageRoot, file)), missingDocumentation: [] });
    assert.equal(await readFile(companion.documentation[0], 'utf8'), `${name} ${version}: ${documentNames[0]}`);
  }
  await rm(resolve(root, 'store/@mnjs/router/DESIGN.md'));
  const partial = run().companionPackages[1];
  assert.equal(partial.packageVersion, '0.1.0');
  assert.deepEqual(partial.missingDocumentation, ['DESIGN.md']);
  assert.deepEqual(partial.documentation, [resolve(root, 'store/@mnjs/router/readme.md')]);
  assert.match(partial.guidance, /installed package.*exact source revision/);
  await rm(resolve(root, 'store/@mnjs/router/readme.md'));
  const missing = run().companionPackages[1];
  assert.deepEqual(missing.documentation, []);
  assert.deepEqual(missing.missingDocumentation, ['readme.md', 'DESIGN.md']);
  assert.equal(missing.guidance, partial.guidance);
  await rm(resolve(app, 'node_modules/@mnjs/html'));
  assert.deepEqual(run().companionPackages.map(item => item.packageName), ['@mnjs/router', '@mnjs/formkit', '@mnjs/test']);
  await writeFile(resolve(root, 'store/@mnjs/router/package.json'), JSON.stringify({
    name: '@mnjs/router', version: '0.1.0', exports: { '.': './explode.js' },
  }));
  const unavailable = run().companionPackages[0];
  assert.equal(unavailable.packageName, '@mnjs/router');
  assert.match(unavailable.guidance, /does not export package.json/);
  assert.equal(unavailable.packageVersion, undefined);
});

test('optional companion failures preserve core discovery and reject escaping document links', async t => {
  const { mkdtemp, mkdir, rm, writeFile, symlink } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const root = await realpath(await mkdtemp(resolve(tmpdir(), 'marionette-companion-errors-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const core = resolve(root, 'node_modules/marionette');
  const html = resolve(root, 'node_modules/@mnjs/html');
  const router = resolve(root, 'node_modules/@mnjs/router');
  await mkdir(resolve(core, 'skills/marionette'), { recursive: true });
  await mkdir(html, { recursive: true });
  await mkdir(router, { recursive: true });
  await writeFile(resolve(core, 'package.json'), JSON.stringify({ name: 'marionette', version: '5.0.1' }));
  await writeFile(resolve(core, 'skills/marionette/SKILL.md'), 'Core guidance');
  await writeFile(resolve(router, 'package.json'), JSON.stringify({ name: '@mnjs/router', version: '0.1.0' }));
  await writeFile(resolve(router, 'readme.md'), 'Router guidance');
  await writeFile(resolve(router, 'DESIGN.md'), 'Router contracts');
  const lookup = () => {
    const result = spawnSync(process.execPath, [resolve(pluginSkill, 'scripts/locate.mjs'), '--project', root], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const run = () => {
    const found = lookup();
    assert.equal(found.packages[0].skillPath, resolve(core, 'skills/marionette/SKILL.md'));
    assert.equal(found.companionPackages[1].packageVersion, '0.1.0');
    const failed = found.companionPackages[0];
    assert.equal(failed.packageName, '@mnjs/html');
    assert.equal(failed.documentation, undefined);
    assert.match(failed.guidance, /lookup failed/);
    return failed;
  };
  await writeFile(resolve(html, 'package.json'), '{invalid json');
  assert.match(run().error, /JSON|property|Invalid package config/i);
  await writeFile(resolve(html, 'package.json'), JSON.stringify({ name: '@mnjs/html', version: '1.0.0' }));
  await writeFile(resolve(root, 'outside.md'), 'Outside package');
  await symlink(resolve(root, 'outside.md'), resolve(html, 'guide.md'));
  assert.match(run().error, /escapes package root: guide.md/);
  await rm(resolve(html, 'guide.md'));
  await mkdir(resolve(html, 'guide.md'));
  assert.match(run().error, /not a file: guide.md/);

  const legacy = resolve(root, 'node_modules/backbone.marionette');
  await mkdir(legacy);
  await writeFile(resolve(legacy, 'package.json'), JSON.stringify({ name: 'backbone.marionette', version: '4.1.3' }));
  const skill = resolve(core, 'skills/marionette/SKILL.md');
  await rm(skill);
  await symlink(resolve(root, 'outside.md'), skill);
  const mixed = lookup();
  assert.equal(mixed.packages[0].skillPath, undefined);
  assert.match(mixed.packages[0].guidance, /exact source revision/);
  assert.match(mixed.packages[1].guidance, /v4 contracts/);
  assert.equal(mixed.companionPackages[1].documentation[0], resolve(router, 'readme.md'));
});

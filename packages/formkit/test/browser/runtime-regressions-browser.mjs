import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {build} from 'vite';

const root = fileURLToPath(new URL('../tmp/runtime-browser/', import.meta.url));
await mkdir(root, {recursive: true});
await writeFile(join(root, 'index.html'), '<!doctype html><html><body><main id="host"></main><script type="module" src="../../browser/runtime-regressions-fixture.mjs"></script></body></html>');
const entry = process.env.FORMKIT_BROWSER_PACKAGE_ENTRY ?? fileURLToPath(new URL('../../dist/index.js', import.meta.url));
await build({root, configFile: false, resolve: {alias: {'@mnjs/formkit': entry}}, build: {outDir: join(root, 'dist'), emptyOutDir: true}});
if (process.env.FORMKIT_BROWSER_BUILD_ONLY === '1') {process.exit(0);}
const server = createServer(async(request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (!/^(?:\/|\/assets\/[\w.-]+\.js)$/.test(path)) {response.writeHead(404).end();return;}
  try {response.writeHead(200, {'Content-Type': path === '/' ? 'text/html' : 'application/javascript'}).end(await readFile(join(root, 'dist', path === '/' ? 'index.html' : path)));} catch {response.writeHead(404).end();}
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({headless: true, chromiumSandbox: true, ...(process.env.FORMKIT_BROWSER_EXECUTABLE_PATH ? {executablePath: process.env.FORMKIT_BROWSER_EXECUTABLE_PATH} : {})});
  const profile = JSON.parse(await readFile(new URL('../../../../config/release-profile.json', import.meta.url), 'utf8'));
  assert.equal(browser.version(), profile.browsers.playwright.browserBuilds.find(browserBuild => browserBuild.name === 'chromium').version);
  const page = await browser.newPage();const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await page.goto(origin);await page.waitForSelector('#answer');
  assert.deepEqual(await page.evaluate(() => [window.receipt.changes.length, window.receipt.fieldChanges.length]), [0, 0]);
  assert.equal(await page.locator('#implicit-token').textContent(), '');
  assert.equal(await page.locator('#explicit-method').textContent(), 'Explicit/Prototype method/STRING METHOD');
  for (const mode of ['schema', 'field', 'projected-field']) {
    const acquired = await page.evaluate(value => window.receipt.verifyAcquisitionCleanup(value), mode);
    assert.deepEqual(acquired, {error: 'Unknown component factory: Missing', buttonCreated: true, childNodes: 0, coreChildren: 0, clicked: 0, disposed: 1, destroyed: 1});
  }
  for (const method of ['reset', 'revert']) {
    await page.evaluate(action => window.receipt.restore(action), method);
    await page.waitForFunction(() => document.querySelector('#answer').value === 'Original');
  }
  for (const value of ['Second', 'Third', 'Fourth']) {
    await page.locator('#answer').fill(value);
    await page.waitForFunction(expected => document.querySelector('#derived').textContent === expected, value);
  }
  await page.locator('#answer').press('Tab');
  assert.ok((await page.evaluate(() => window.receipt.nativeChanges)).includes('change'));
  await page.locator('#hosted-editor').fill('Retained editor');
  await page.evaluate(() => {window.editor = document.querySelector('#hosted-editor');window.receipt.panel.render();});
  assert.equal(await page.evaluate(() => document.querySelector('#hosted-editor') === window.editor && window.editor.value === 'Retained editor' && window.receipt.destroyedEditors === 0), true);
  await page.locator('#save').click();await page.waitForFunction(() => window.receipt.submissions.length === 1);
  await page.locator('#save').click();
  assert.equal(await page.evaluate(() => window.receipt.submissions.length), 1);
  await page.evaluate(async() => {window.receipt.releases.splice(0).forEach(release => release());await window.receipt.pending;});
  await page.evaluate(() => window.receipt.clearPendingErrors('setErrors'));
  assert.equal(await page.locator('#host').textContent().then(text => text.includes('Obsolete error')), false);
  await page.evaluate(() => window.receipt.destroy());
  assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
  assert.deepEqual(errors, []);
  const report = {passed: true, browser: await browser.version(), executable: process.env.FORMKIT_BROWSER_EXECUTABLE_PATH ?? 'Playwright Chromium', entry: process.env.FORMKIT_BROWSER_PACKAGE_ENTRY ? 'packed package dist/index.js with published Marionette 5.2.0' : 'built dist/index.js with published Marionette 5.2.0', checks: ['initial callbacks', 'declared root tokens and explicit methods', 'failed initial schema and field acquisition cleanup', 'synchronous reset and revert', 'successive nested-call updates', 'native attrs.onChange', 'hosted View rerender', 'duplicate ordinary async submit', 'unmounted error clearing', 'teardown'], releaseCertification: false};
  await writeFile(join(root, 'result.json'), JSON.stringify(report, null, 2) + '\n');console.log(JSON.stringify(report));
} finally {await browser?.close();await new Promise(resolve => server.close(resolve));}

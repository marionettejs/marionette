import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { idleControl, rendererStages, retainedAfterCycles } from './profile.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const work = fileURLToPath(new URL('../../tmp/browser', import.meta.url));
const dist = join(work, 'benchmark');
const receipt = JSON.parse(await readFile(join(work, 'peer-results.json'), 'utf8'));
const profile = JSON.parse(await readFile(new URL('../../../../../config/release-profile.json', import.meta.url), 'utf8'));
const expectedChromium = profile.browsers.playwright.browserBuilds.find(browserBuild => browserBuild.name === 'chromium').version;
const peerLock = await readFile(new URL('../../../package-lock.json', import.meta.url));
const lock = JSON.parse(peerLock);
const htmlPackage = '@mnjs/html';
const htmlVersion = '1.0.0';
const htmlLock = lock.packages[`node_modules/${htmlPackage}`];
const htmlManifest = JSON.parse(await readFile(new URL('../../../node_modules/@mnjs/html/package.json', import.meta.url)));
assert.equal(lock.packages[''].devDependencies[htmlPackage], htmlVersion, 'Benchmark must pin the HTML renderer');
assert.equal(htmlManifest.name, htmlPackage);
assert.equal(htmlManifest.version, htmlVersion, 'Wrong installed HTML renderer');
assert.equal(htmlLock?.version, htmlVersion, 'Wrong locked HTML renderer');
assert.equal(htmlLock.resolved, 'https://registry.npmjs.org/@mnjs/html/-/html-1.0.0.tgz');
assert.match(htmlLock.integrity, /^sha512-/);
const marionetteDomApi = { package: htmlPackage, version: htmlVersion, integrity: htmlLock.integrity };
const browserOptions = { chromiumSandbox: true };
const hash = data => createHash('sha256').update(data).digest('hex');
await build({
  root: here, configFile: false,
  resolve: { alias: { '@mnjs/formkit': join(work, 'packed-formkit/dist/index.js') } },
  build: { outDir: dist, emptyOutDir: true, target: 'esnext' },
});
const assets = await readdir(join(dist, 'assets'));
const provenance = {
  source: receipt.source, prHead: process.env.FORMKIT_BENCH_PR_HEAD ?? null,
  tarballSHA256: receipt.tarballSHA256, peers: receipt.peers, peerLockSHA256: hash(peerLock),
  fixtureSHA256: hash(await readFile(join(here, 'fixture.mjs'))), marionetteDomApi,
  sharedComparisonArtifacts: {
    purpose: 'Runtime comparison harness only; not independent production arms or initial/lazy bundle sizes',
    sha256: Object.fromEntries(await Promise.all(assets.map(async asset => [asset, hash(await readFile(join(dist, 'assets', asset)))]))),
  },
  runner: { os: process.platform, arch: process.arch, cpu: cpus()[0]?.model },
};
await writeFile(join(work, 'benchmark-provenance-results.json'), `${JSON.stringify(provenance, null, 2)}\n`);
if (process.env.FORMKIT_BROWSER_BUILD_ONLY === '1') { process.exit(0); }
const readiness = process.env.FORMKIT_BENCH_READINESS === '1';
const profiling = process.env.FORMKIT_BENCH_PROFILE === '1';
assert.ok(!profiling || !readiness, 'Choose one diagnostic mode');
const reportName = profiling ? 'phase-profile-results.json' : readiness ? 'readiness-witness-results.json' : 'benchmark-samples-results.json';
const arms = ['marionette', 'vue', 'react'];
const orders = arms.flatMap(a => arms.filter(b => b !== a).map(b => [a, b, arms.find(c => c !== a && c !== b)]));
const server = createServer(async(request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  const asset = path === '/' ? 'index.html' : path.slice(1);
  if (!/^(?:index\.html|assets\/[A-Za-z0-9_.-]+\.js)$/.test(asset)) {
    response.writeHead(404).end(); return;
  }
  try {
    const body = await readFile(join(dist, asset));
    response.writeHead(200, { 'Content-Type': asset === 'index.html' ? 'text/html; charset=utf-8' : 'application/javascript' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
async function waitForBench(page) {
  await page.waitForFunction(() => window.bench || window.benchSetupFailure);
  const failure = await page.evaluate(() => window.benchSetupFailure);
  assert.equal(failure, undefined, `Benchmark fixture failed to set up: ${failure}`);
}

async function verifyHtmlInFreshBrowser(origin) {
  const preflight = await chromium.launch(browserOptions);
  try {
    assert.equal(preflight.version(), expectedChromium, 'Benchmark browser must match the release profile');
    const page = await preflight.newPage({ viewport: { width: 1000, height: 800 } });
    page.setDefaultTimeout(12000);
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    const response = await page.goto(`${origin}/?arm=marionette&fields=450&shape=flat&preflight=1`);
    assert.equal(response.status(), 200, 'Benchmark preflight page unavailable');
    await waitForBench(page);
    const proof = await page.evaluate(() => window.bench.report.marionetteDomApi);
    assert.deepEqual(proof, {
      methods: ['setContents', 'detachContents', 'notifyAttach', 'notifyDetach'],
      view: true, region: true, rendered: true, destroyed: true,
    }, 'Expected globally installed HtmlDomApi and ordinary View/Region lifecycle');
    return { ...proof, chromium: preflight.version() };
  } finally {
    await preflight.close();
  }
}

async function witness(page, fields) {
  const baseline = await page.evaluate(() => window.bench.validationSnapshot());
  assert.deepEqual(baseline.ruleNames, [['rule_required'], ['rule_length']]);
  assert.equal(baseline.blocking, 2);
  assert.equal(baseline.validating, 0);
  assert.equal(baseline.coreInputs, fields);

  const submit = page.locator('button[type=submit],input[type=submit]');
  await submit.click();
  await page.waitForFunction(() => window.bench.validationSnapshot().invalidSaves === 1 && !window.bench.readSubmission());
  const middle = Math.floor(fields / 2);
  for (const i of [0, middle]) {
    await page.locator(`#field-${i}`).fill(`original-${i}`);
  }
  await page.waitForFunction(() => window.bench.validationSnapshot().blocking === 0);
  await submit.click();
  await page.waitForFunction(() => window.bench.readSubmission());
  const submission = await page.evaluate(() => window.bench.readSubmission());
  assert.deepEqual(submission, Object.fromEntries(Array.from({ length: fields }, (_, i) => [`field${i}`, `original-${i}`])));

  await page.evaluate(() => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Core destroy receipts did not finish within 12s')), 12000);
    window.bench.observeDestroy().then(resolve, reject).finally(() => clearTimeout(timer));
  }));
  const data = await page.evaluate(() => window.bench.report);
  assert.equal(data.destroyedCount, fields + 1);
  return { ...data, baseline, payloadVerified: true };
}

async function collectProfiles(browser, origin, rows) {
  async function readout(identity, read) {
    const row = { ...identity, version: browser.version() };
    rows.push(row);
    try {
      row.observed = await read();
    } catch (error) {
      row.error = String(error);
      process.exitCode = 1;
    }
    await writeFile(join(work, reportName), `${JSON.stringify(rows, null, 2)}\n`);
    console.log(row.kind, row.arm, row.error ?? 'verified');
  }
  for (const front of [true, false]) {
    for (const [block, order] of [orders[0], orders[3], orders[4]].entries()) {
      for (const arm of order) {
        await readout({ kind: 'renderer', arm, front, block }, () => rendererStages(browser, origin, arm, front));
      }
    }
  }
  for (const arm of arms) {
    await readout({ kind: 'memory-control', arm }, () => idleControl(browser, origin, arm));
    await readout({ kind: 'memory-cycles', arm }, () => retainedAfterCycles(browser, origin, arm));
  }
}

let browser;
const rows = [];
try {
  await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  marionetteDomApi.preflight = await verifyHtmlInFreshBrowser(origin);
  await writeFile(join(work, 'benchmark-provenance-results.json'), `${JSON.stringify(provenance, null, 2)}\n`);
  browser = await chromium.launch(browserOptions);
  assert.equal(browser.version(), marionetteDomApi.preflight.chromium, 'Preflight and sample browsers differ');
  console.log(`Sandboxed Chromium ${browser.version()}`);
  if (profiling) { await collectProfiles(browser, origin, rows); }
  for (const shape of (profiling ? [] : readiness ? ['validated'] : ['flat', 'validated'])) {
    for (const fields of [450, 1500]) {
      shapeSamples: for (const [block, order] of (readiness ? [arms] : [orders[0], orders[3], ...orders]).entries()) {
        for (const arm of order) {
          const sample = { shape, fields, block, arm, warmup: !readiness && block < 2, correct: false, chromium: browser.version() };
          rows.push(sample);
          let page;
          try {
            page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
            page.setDefaultTimeout(12000);
            await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
            await page.goto(`${origin}/?arm=${arm}&fields=${fields}&shape=${shape}&witness=${Number(readiness)}`);
            await waitForBench(page);
            await page.evaluate(() => new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Form mount did not settle within 12s')), 12000);
              window.bench.mount().then(resolve, reject).finally(() => clearTimeout(timer));
            }));
            if (readiness) {
              Object.assign(sample, await witness(page, fields), { correct: true });
            } else {
              const input = page.locator(`#field-${Math.floor(fields / 2)}`);
              const values = ['edited-alpha', 'edited-bravo', 'edited-charl'];
              for (const [i, value] of values.entries()) {
                if (i === 2) {
                  await page.evaluate(async() => {
                    for (let j = 0; j < 2; j++) { await new Promise(resolve => requestAnimationFrame(resolve)); }
                    await new Promise(resolve => setTimeout(resolve, 600));
                  });
                }
                await page.evaluate(text => window.bench.armEdit(text), value);
                await input.fill(value);
                await page.waitForFunction(expected => window.bench.report.events.at(-1)?.value === expected, value);
              }
              await page.locator('button[type=submit],input[type=submit]').click();
              await page.waitForFunction(() => window.bench.readSubmission());
              assert.equal(await page.evaluate(expected => window.bench.verifySubmission(expected), values.at(-1)), true);
              await page.evaluate(() => window.bench.destroy());
              const data = await page.evaluate(() => window.bench.report);
              assert.equal(data.events.length, 3);
              assert.ok(data.events.every(e => e.trusted && e.capture >= e.armedAt && e.commit >= e.capture));
              assert.ok(data.events[2].capture - data.events[1].commit >= 600);
              const [first, warm, late] = data.events.map(e => e.commit - e.capture);
              Object.assign(sample, data, {
                firstCaptureToCommitMs: first, warmCaptureToCommitMs: warm, lateCaptureToCommitMs: late,
                settleToFirstCaptureMs: data.events[0].capture - data.mountSettledMs,
                firstCommitToWarmCaptureMs: data.events[1].capture - data.events[0].commit,
                correct: true,
              });
            }
          } catch (error) {
            sample.error = String(error);
            process.exitCode = 1;
          } finally {
            await page?.close();
          }
          await writeFile(join(work, reportName), `${JSON.stringify(rows, null, 2)}\n`);
          console.log(shape, fields, block, arm, sample.correct ? 'verified' : sample.error);
          if (!sample.correct) { break shapeSamples; }
        }
      }
    }
  }
} finally {
  await browser?.close();
  server.close();
  await writeFile(join(work, reportName), `${JSON.stringify(rows, null, 2)}\n`);
}

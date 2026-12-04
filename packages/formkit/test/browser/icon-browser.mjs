import assert from 'node:assert/strict';

export async function standaloneIcon(browser, arm, origin) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=standalone-icon&arm=${arm}`);
    const waitForRequest = name => page.waitForFunction(icon => window.receipt?.requests.includes(icon), name);
    const complete = name => page.evaluate(icon => window.receipt.resolve(icon), name);
    const title = () => page.locator('#host svg title').textContent();
    const button = page.getByRole('button', { name: 'Run icon action', exact: true });

    await waitForRequest('standalone-initial');
    assert.equal(await button.count(), 0, 'A named icon waits for its loader before appearing');
    await page.evaluate(() => window.receipt.rename('standalone-current'));
    await waitForRequest('standalone-current');
    await complete('standalone-current');
    await button.waitFor();
    assert.equal(await title(), 'standalone-current');
    assert.equal(await button.locator('svg path').evaluate(el => el.namespaceURI), 'http://www.w3.org/2000/svg');
    assert.equal(await button.getAttribute('tabindex'), '0');
    await page.keyboard.press('Tab');
    assert.ok(await button.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    assert.deepEqual(await page.evaluate(() => [window.receipt.presses, window.receipt.clicks.length]), [
      [['Enter', true], [' ', true]], 2,
    ]);

    await complete('standalone-initial');
    // Vue 2.10.0 resolves the visible SVG from the old request too; observe this peer difference.
    const retainedCurrent = (await title()) === 'standalone-current';
    if (arm !== 'vue') { assert.ok(retainedCurrent, 'A retired request must not overwrite the current icon'); }

    await page.evaluate(() => window.receipt.rename('standalone-after-destroy'));
    await waitForRequest('standalone-after-destroy');
    await page.evaluate(() => window.receipt.destroy());
    await complete('standalone-after-destroy');
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(pageErrors, []);
    return { renderedNamedIcon: true, trustedKeyboardActivations: 2, retainedCurrent, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

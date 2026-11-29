import assert from 'node:assert/strict';

export async function validationSummary(browser, arm, origin) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=validation-summary&arm=${arm}`);
    await page.waitForFunction(() => window.receipt && document.querySelector('#summary-email'));
    const summary = page.locator('[aria-live="polite"]').filter({ has: page.locator('a[href^="#summary-"]') });
    const send = page.getByRole('button', { name: 'Send', exact: true });
    assert.equal(await summary.count(), 0, 'The validation summary stays quiet before submit');

    await send.click();
    await summary.waitFor({ state: 'visible' });
    assert.deepEqual(await summary.getByRole('link').evaluateAll(links => links.map(link => [
      link.getAttribute('href'), link.textContent.trim(),
    ])), [['#summary-name', 'Name is required.'], ['#summary-email', 'Email is required.']]);
    assert.equal(await page.evaluate(() => window.receipt.submissions.length), 0);
    await page.waitForFunction(() => document.activeElement?.getAttribute('href') === '#summary-name');

    const emailError = summary.locator('a[href="#summary-email"]');
    await emailError.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'summary-email');
    assert.equal(await page.evaluate(() => location.hash), '');

    const corrected = ({ id, value }) => {
      const field = document.getElementById(id);
      return field.value === value && !field.getAttribute('aria-describedby');
    };
    const values = { name: 'Example Person', email: 'someone@example.test' };
    await page.keyboard.insertText(values.email);
    await page.waitForFunction(corrected, { id: 'summary-email', value: values.email });
    const correctedLinksRetire = [];
    if (arm !== 'react') { await emailError.waitFor({ state: 'detached' }); }
    correctedLinksRetire.push(await emailError.count() === 0);

    await page.locator('#summary-name').fill(values.name);
    await page.waitForFunction(corrected, { id: 'summary-name', value: values.name });
    // FormKit React 2.9 can retain the old summary until the next submission.
    if (arm !== 'react') { await summary.waitFor({ state: 'detached' }); }
    correctedLinksRetire.push(await summary.count() === 0);

    await send.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [values]);
    await summary.waitFor({ state: 'detached' });
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(pageErrors, []);
    return { firstErrorFocused: true, keyboardJumpFocusedField: true, correctedLinksRetire, clearAfterSave: true, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

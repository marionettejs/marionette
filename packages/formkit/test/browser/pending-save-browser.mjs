import assert from 'node:assert/strict';

export async function pendingSaveReplacement(browser, origin) {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=pending-save&arm=marionette`);
    const email = page.getByRole('textbox', { name: 'Email', exact: true });
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await email.fill('first@example.test');
    await save.click();
    // The disabled email proves this is a pending valid Save, not just queued input.
    await page.waitForFunction(() => document.querySelector('#pending-save-first-email')?.disabled);
    assert.equal(await page.evaluate(() => window.receipt.oldNodeIsRegistered()), true);

    await page.evaluate(() => window.receipt.replace());
    await page.locator('#pending-save-first').waitFor({ state: 'detached' });
    const replacement = page.locator('#pending-save-replacement-email');
    await replacement.fill('replacement@example.test');
    await replacement.focus();
    await replacement.evaluate(input => { window.replacementEmail = input; });
    assert.equal(await page.evaluate(() => window.receipt.oldNodeIsRegistered()), false);

    await page.evaluate(() => window.receipt.resolveOldSave());
    await page.waitForFunction(() => window.receipt.returned);
    assert.deepEqual(await replacement.evaluate(input => ({
      same: input === window.replacementEmail,
      value: input.value, focused: document.activeElement === input, disabled: input.disabled,
    })), { same: true, value: 'replacement@example.test', focused: true, disabled: false });
    const error = await page.evaluate(() => window.receipt.lateFieldError);
    assert.equal(await page.getByText(error, { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => window.receipt.oldNodeIsRegistered()), false);

    await save.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 2);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [
      { owner: 'first', values: { email: 'first@example.test' } },
      { owner: 'replacement', values: { email: 'replacement@example.test' } },
    ]);
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(pageErrors, []);
    return { lateFieldErrorsIsolated: true, replacementSaved: true, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

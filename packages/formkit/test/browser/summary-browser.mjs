import assert from 'node:assert/strict';
import { sampleServerErrors } from './summary-fixture.mjs';

export async function validSubmissionSummary(browser, arm, origin) {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=validation-summary&arm=${arm}`);
    await page.waitForFunction(() => window.receipt && document.querySelector('#summary-email'));
    await page.locator('#summary-name').fill('Example Person');
    await page.locator('#summary-email').fill('someone@example.test');
    const send = page.getByRole('button', {name: 'Send', exact: true});
    await send.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    await page.evaluate(() => window.receipt.rejectSave());
    await page.locator('[data-server-errors]').getByText(sampleServerErrors.form, {exact: true}).waitFor({state: 'visible'});
    const summary = page.locator('[aria-live="polite"] a[href="#summary-email"]');
    assert.equal(await summary.count(), 0, 'A valid Save must not expose later errors in the summary');
    await page.locator('#summary-name').fill('');
    await send.click();
    await summary.waitFor({state: 'visible'});
    assert.equal(await summary.textContent(), sampleServerErrors.email);
    assert.equal(await page.evaluate(() => window.receipt.submissions.length), 1, 'The incomplete attempt must not submit again');
    let resetClearedMessagesAndRetainedLatch;
    if (arm === 'marionette') {
      await page.evaluate(() => window.receipt.reset());
      await summary.waitFor({state: 'detached'});
      assert.equal(await page.locator('[data-server-errors]').textContent(), '');
      await page.evaluate(() => window.receipt.rejectSave());
      await summary.waitFor({state: 'visible'});
      resetClearedMessagesAndRetainedLatch = true;
    }
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(errors, []);
    return {validSaveKeptSummaryHidden: true, laterErrorsStayedQuiet: true, invalidAttemptOpenedSummary: true, resetClearedMessagesAndRetainedLatch, cleanTeardown: true};
  } finally {await page.close();}
}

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
    // FormKit React 2.10.0 can retain the old summary until the next submission.
    if (arm !== 'react') { await summary.waitFor({ state: 'detached' }); }
    correctedLinksRetire.push(await summary.count() === 0);

    await send.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [values]);
    await summary.waitFor({ state: 'detached' });

    // Model a response after the real, locally valid Save. No request leaves the fixture.
    await page.evaluate(() => window.receipt.rejectSave());
    const messages = page.locator('[data-server-errors]');
    const formError = messages.getByText(sampleServerErrors.form, { exact: true });
    await formError.waitFor({ state: 'visible' });
    assert.equal(await page.getByText(sampleServerErrors.form, { exact: true }).count(), 1);
    const email = page.locator('#summary-email');
    const hasDescription = ({ text }) => {
      const input = document.getElementById('summary-email');
      return (input.getAttribute('aria-describedby') || '').split(/\s+/).some(id =>
        id && input.ownerDocument.getElementById(id)?.textContent.trim() === text);
    };
    await page.waitForFunction(hasDescription, { text: sampleServerErrors.email });
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [values]);

    const revised = { ...values, email: 'revised@example.test' };
    await email.fill(revised.email);
    await page.evaluate(() => window.receipt.clearSaveErrors());
    await formError.waitFor({ state: 'hidden' });
    await page.waitForFunction(corrected, { id: 'summary-email', value: revised.email });
    await send.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 2);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [values, revised]);
    // As with client validation above, a peer's summary may not refresh until resubmission.
    await summary.waitFor({ state: 'detached' });
    assert.equal(await page.getByText(sampleServerErrors.email, { exact: true }).count(), 0);

    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(pageErrors, []);
    return { firstErrorFocused: true, keyboardJumpFocusedField: true, correctedLinksRetire, clearAfterSave: true,
      serverMessagesAndRetry: true, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

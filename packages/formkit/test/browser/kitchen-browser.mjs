import assert from 'node:assert/strict';
import { edits } from './kitchen-fixture.mjs';

export async function selectOptionsRefresh(browser, origin) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=select-options&arm=marionette`);
    const select = page.locator('#choice');
    await select.waitFor({ state: 'visible' });
    assert.deepEqual(await select.locator('option').evaluateAll(options => options.map(option => option.value)), ['remove', 'keep']);
    assert.equal(await select.inputValue(), 'keep');
    await select.focus();
    const original = await select.elementHandle();
    await page.evaluate(() => window.receipt.refreshOptions());
    await page.waitForFunction(() => [...document.querySelector('#choice').options].map(option => option.value).join(',') === 'keep,new');
    const retained = await original.evaluate(element => ({
      sameSelect: element === element.ownerDocument.querySelector('#choice'),
      focused: element === element.ownerDocument.activeElement,
      value: element.value,
      options: [...element.options].map(option => option.value),
    }));
    assert.deepEqual(retained, { sameSelect: true, focused: true, value: 'keep', options: ['keep', 'new'] });
    await select.selectOption('new');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    const submissions = await page.evaluate(() => window.receipt.submissions);
    assert.deepEqual(submissions, [{ choice: 'new' }]);
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await original.evaluate(element => element.isConnected), false);
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.deepEqual(errors, []);
    return { ...retained, submissions, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

export async function stockReset(browser, origin) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(`${origin}/?scenario=stock-reset&arm=marionette`);
    const note = page.getByRole('textbox', { name: 'Note', exact: true });
    const upload = page.getByLabel('File', { exact: true });
    await note.waitFor({ state: 'visible' });
    await upload.setInputFiles({ name: 'reset.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic reset fixture') });
    assert.equal(await upload.evaluate(input => input.files.length), 1);
    await page.getByRole('checkbox', { name: 'Consent', exact: true }).check();
    await page.waitForFunction(() => {
      const values = window.receipt.readValues();
      return values.consent === true && values.file.length === 1 && values.file[0].name === 'reset.txt';
    });
    await page.evaluate(() => { window.resetControls = [...document.querySelectorAll('#host input')]; });
    await note.fill('Pending edit');
    assert.equal(await note.inputValue(), 'Pending edit');
    assert.equal(await page.evaluate(() => window.receipt.readValues().note), 'Initial', 'The text edit must still be pending');

    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    const restored = () => {
      const controls = [...document.querySelectorAll('#host input')];
      return {
        sameControls: controls.length === window.resetControls.length && controls.every((input, index) => input === window.resetControls[index]),
        note: document.querySelector('#reset-note').value,
        consent: document.querySelector('#reset-consent').checked,
        files: document.querySelector('#reset-file').files.length,
        values: window.receipt.readValues(),
      };
    };
    const initial = { note: 'Initial', consent: false, file: [] };
    const expected = { sameControls: true, note: 'Initial', consent: false, files: 0, values: initial };
    assert.deepEqual(await page.evaluate(restored), expected);
    await page.evaluate(() => window.receipt.settled());
    assert.deepEqual(await page.evaluate(restored), expected, 'Retired edits must not overwrite reset values');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    const submissions = await page.evaluate(() => window.receipt.submissions);
    assert.deepEqual(submissions, [initial]);
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host').evaluate(host => host.childNodes.length), 0);
    assert.equal(await page.evaluate(() => window.resetControls.some(input => input.isConnected)), false);
    assert.deepEqual(errors, []);
    return { pendingEditWasUncommitted: true, ...expected, submissions, cleanTeardown: true };
  } finally {
    await page.close();
  }
}

const file = { name: 'fixture.txt', bytes: 'synthetic fixture' };
const multipleFiles = [
  { name: 'fixture-alpha.txt', bytes: 'first synthetic file' },
  { name: 'fixture-omega.txt', bytes: 'second synthetic file' },
];
const browserFile = ({ name, bytes }) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(bytes) });

function submittedFileNamesAndBytes(page, index) {
  return page.evaluate(async submission => {
    const { file: uploads, ...submitted } = window.receipt.submissions[submission];
    const files = await Promise.all(uploads.map(async({ name, file: upload }) => ({
      name, bytes: await upload.text(),
    })));
    return { ...submitted, file: files };
  }, index);
}
const values = {
  ...edits,
  select: 'beta', checkbox: ['beta'], radio: 'beta',
  file: [file], hidden: 'fixture-only', meta: 'example-metadata',
  group: { nested: 'nested edit' }, list: ['first item'],
};

export async function stockKitchen(browser, arm, origin) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const field = key => page.locator('#field-' + key);
  try {
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin + '/?' + new URLSearchParams({ arm, scenario: 'stock-kitchen' }));
    await field('save').waitFor();
    const datetimeLocalType = await field('datetimeLocal').evaluate(input => input.type);
    assert.equal(datetimeLocalType, 'datetime-local', arm + ' native datetime-local control');
    for (const [key, value] of Object.entries({ ...edits, nested: 'nested edit', item: 'first item' })) {
      const input = field(key);
      if (key === 'range') {
        await input.press('Home');
        for (let i = 0; i < 7; i++) {await input.press('ArrowRight');}
      } else {
        await input.fill(value);
      }
    }
    await field('select').selectOption('beta');
    await page.locator('input[type=checkbox][value=beta]').press('Space');
    await page.locator('input[type=radio][value=alpha]').press('Space');
    await page.locator('input[type=radio][value=alpha]').press('ArrowRight');
    const upload = field('file');
    await upload.setInputFiles(browserFile(file));
    await field('auxiliary').click();
    assert.equal(await page.evaluate(() => window.receipt.submissions.length), 0, 'non-submit button');
    await field('save').click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    const payload = await submittedFileNamesAndBytes(page, 0);
    assert.deepEqual(payload, values, arm + ' stock input payload');
    await page.getByRole('button', { name: 'Remove fixture.txt', exact: true }).click();
    assert.equal(await field('file').evaluate(el => el.files.length), 0, 'file input reset');
    await field('save').click();
    await page.waitForFunction(() => window.receipt.submissions.length === 2);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions[1].file), []);

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), upload.click()]);
    assert(chooser.isMultiple(), arm + ' opens the multiple-file chooser');
    await chooser.setFiles(multipleFiles.map(browserFile));
    const removeAll = page.getByRole('button', { name: 'Remove all', exact: true });
    await removeAll.waitFor({ state: 'visible' });
    for (const { name } of multipleFiles) {
      await page.getByText(name, { exact: true }).waitFor({ state: 'visible' });
    }
    await field('save').click();
    await page.waitForFunction(() => window.receipt.submissions.length === 3);
    assert.deepEqual(await submittedFileNamesAndBytes(page, 2), { ...values, file: multipleFiles },
      arm + ' submits both chosen files in native order');

    await removeAll.press('Enter');
    await removeAll.waitFor({ state: 'hidden' });
    assert.deepEqual(await upload.evaluate(el => ({
      count: el.files.length, focused: el.ownerDocument.activeElement === el,
    })), { count: 0, focused: true }, arm + ' Remove all clears the native picker and restores focus');
    await field('save').click();
    await page.waitForFunction(() => window.receipt.submissions.length === 4);
    assert.deepEqual(await submittedFileNamesAndBytes(page, 3), { ...values, file: [] });

    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host form, #host input, #host button').count(), 0);
    assert.deepEqual(errors, []);
    await stockConsent(browser, arm, origin);
    return { fixture: 'stock', consent: true, payloadKeys: Object.keys(payload).sort(), fileCleared: true,
      multipleFileChooserCleared: true, datetimeLocalType, destroyed: true };
  } finally {
    await page.close();
  }
}

async function stockConsent(browser, arm, origin) {
  const page = await browser.newPage({ locale: 'en-US' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin + '/?' + new URLSearchParams({ arm, scenario: 'stock-kitchen', case: 'consent' }));
    const consent = page.getByRole('checkbox', { name: 'Consent', exact: true });
    const save = page.getByRole('button', { name: 'Save sample', exact: true });
    const message = page.getByText('Please accept the consent.', { exact: true });
    await page.waitForFunction(() => window.receipt?.readConsent() === false);
    assert.equal(await consent.isChecked(), false);
    assert.equal(await message.isVisible(), false);
    await consent.evaluate(input => {
      if (!input.matches('input[type=checkbox]') || !input.form) { throw Error('Expected owned native checkbox'); }
      const evidence = { changes: [], submits: [] };
      window.consentEvidence = evidence;
      input.addEventListener('change', event => {
        evidence.changes.push(event.isTrusted && event.target === input);
      });
      input.form.addEventListener('submit', event => {
        evidence.submits.push([event.isTrusted && event.target === input.form, event.submitter?.id]);
      }, { capture: true });
    });

    await consent.press('Space');
    await page.waitForFunction(() => window.receipt.readConsent() === true && window.consentEvidence.changes.length === 1);
    assert.equal(await consent.isChecked(), true);
    await save.click();
    await page.waitForFunction(() => window.receipt.submissions.length === 1);
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [{ consent: true }]);

    await consent.press('Space');
    await page.waitForFunction(() => window.receipt.readConsent() === false && window.consentEvidence.changes.length === 2);
    assert.equal(await consent.isChecked(), false);
    await save.click();
    await message.waitFor({ state: 'visible' });
    assert.deepEqual(await page.evaluate(() => window.receipt.submissions), [{ consent: true }]);
    assert.deepEqual(await page.evaluate(() => window.consentEvidence), {
      changes: [true, true],
      submits: [[true, 'field-save'], [true, 'field-save']],
    });
    await page.evaluate(() => window.receipt.destroy());
    assert.equal(await page.locator('#host form, #host input, #host button').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

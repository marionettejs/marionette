import assert from 'node:assert/strict';
import { edits } from './kitchen-fixture.mjs';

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
    return { fixture: 'stock', payloadKeys: Object.keys(payload).sort(), fileCleared: true,
      multipleFileChooserCleared: true, datetimeLocalType, destroyed: true };
  } finally {
    await page.close();
  }
}

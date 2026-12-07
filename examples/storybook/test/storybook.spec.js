import { expect, test } from '@playwright/test';

const storyPath = '/?path=/story/examples-draft-editor--blank';
const preview = page => page.frameLocator('#storybook-preview-iframe');

test('Controls update the View and keep its draft; Save reaches Actions', async({ page }) => {
  await page.goto(storyPath);
  const frame = preview(page);
  const draft = frame.getByRole('textbox', { name: 'Draft' });

  await draft.fill('Keep this draft');
  const originalInput = await draft.elementHandle();
  await page.getByRole('tab', { name: /^Controls/ }).click();
  await page.locator('#control-title').fill('Renamed in Controls');
  await expect(frame.getByRole('heading', { name: 'Renamed in Controls' })).toBeVisible();
  await expect(draft).toHaveValue('Keep this draft');
  expect(await originalInput.evaluate(node => node.isConnected)).toBe(true);

  await frame.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('tab', { name: /^Actions/ }).click();
  await expect(page.getByText(/onSave/).last()).toBeVisible();
  await expect(page.getByText(/Keep this draft/).last()).toBeVisible();
});

test('switching stories destroys the old View and releases its Radio subscription', async({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto(storyPath);
  const frame = preview(page);
  const output = frame.getByRole('status', { name: 'Refreshes received' });
  await frame.getByRole('button', { name: 'Broadcast refresh' }).click();
  await expect(output).toHaveText('1');
  const retiredOutput = await output.elementHandle();

  await page.getByText('Prefilled', { exact: true }).click();
  await expect(frame.getByRole('heading', { name: 'Continue editing' })).toBeVisible();
  expect(await retiredOutput.evaluate(node => node.isConnected)).toBe(false);

  await frame.getByRole('button', { name: 'Broadcast refresh' }).click();
  await expect(output).toHaveText('1');
  expect(await retiredOutput.evaluate(node => node.value)).toBe('1');
  expect(errors).toEqual([]);

  await page.getByText('Blank', { exact: true }).click();
  await expect(frame.getByRole('heading', { name: 'New draft' })).toBeVisible();
  await expect(output).toHaveText('0');
});

test('the Docs page keeps simultaneous View instances independent', async({ page }) => {
  await page.goto('/?path=/docs/examples-draft-editor--docs');
  const frame = preview(page);
  const drafts = frame.getByRole('textbox', { name: 'Draft' });
  await expect(drafts).toHaveCount(3);
  await expect(drafts.nth(0)).toHaveValue('');
  await expect(drafts.nth(1)).toHaveValue('');
  await expect(drafts.nth(2)).toHaveValue('An existing draft');

  await drafts.nth(0).fill('Only in the first View');
  await expect(drafts.nth(0)).toHaveValue('Only in the first View');
  await expect(drafts.nth(1)).toHaveValue('');
  await expect(drafts.nth(2)).toHaveValue('An existing draft');
});

for (const [story, phase] of [['create-fails', 'create'], ['render-fails', 'render']]) {
  test(`shows a ${ phase } failure and can switch away from it`, async({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.addEventListener('example:failed-view-destroyed', () => {
        document.documentElement.setAttribute('data-failed-view-destroyed', '');
      });
    });

    await page.goto(`/?path=/story/examples-mount-failure--${ story }`);
    const frame = preview(page);
    await expect(frame.getByRole('alert')).toHaveText(`Could not mount the story: Example ${ phase } failure`);
    if (phase === 'render') {
      await expect(frame.locator('html')).toHaveAttribute('data-failed-view-destroyed', '');
    }

    await page.getByRole('button', { name: 'Expand Draft Editor' }).click();
    await page.getByText('Blank', { exact: true }).click();
    await expect(frame.getByRole('heading', { name: 'New draft' })).toBeVisible();
    await expect(frame.getByRole('alert')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

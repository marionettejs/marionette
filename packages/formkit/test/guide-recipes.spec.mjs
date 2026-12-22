import { expect, it, vi } from 'vitest';
import { mountReviewForm } from 'virtual:formkit-review-recipe';
import 'virtual:formkit-ui-recipe';
import { testHost, testResource } from './fixtures/test-resources.mjs';

function setup(save = vi.fn()) {
  const host = testHost();
  const region = testResource(mountReviewForm(host, save));
  const view = region.currentView;
  const email = host.querySelector('.email input');
  const confirmation = host.querySelector('.confirmation input');
  const summary = host.querySelector('[aria-live="polite"]');
  const submit = () => host.querySelector('button').click();
  return { host, view, email, confirmation, summary, save, submit };
}

function type(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

it('blocks on attached confirmation without contributing it to the business payload', async() => {
  const { view, email, confirmation, summary, submit, save } = setup();
  type(email, 'ada@example.test');
  submit();
  await vi.waitFor(() => expect(summary.textContent).toContain('Confirmation is required.'));
  expect(save).not.toHaveBeenCalled();
  const link = summary.querySelector('a');
  expect(document.activeElement).toBe(link);
  link.click();
  expect(document.activeElement).toBe(confirmation);

  type(confirmation, 'Reviewed');
  submit();
  await vi.waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ email: 'ada@example.test' }));
  expect(view.form.getValues().confirmation).toBe('Reviewed');
  await vi.waitFor(() => expect(summary.textContent).not.toContain('Confirmation is required.'));
});

it('demonstrates why ignore is not validation without value contribution', async() => {
  const { view, email, summary, save, submit } = setup();
  view.getRegion('confirmation').empty();
  view.showChildView('confirmation', view.form.field({
    name: 'confirmation', label: 'Confirmation', validation: 'required', ignore: true,
  }));
  submit();
  await vi.waitFor(() => expect(summary.textContent).toContain('Email is required.'));
  expect(summary.textContent).not.toContain('Confirmation');
  expect(save).not.toHaveBeenCalled();

  type(email, 'ada@example.test');
  submit();
  await vi.waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ email: 'ada@example.test' }));
  expect(view.form.getFormState().valid).toBe(true);
  expect(summary.textContent).not.toContain('Confirmation');
});

it('keeps a service failure through edits and clears it on a successful retry', async() => {
  const { host, view, email, confirmation, summary, save, submit } = setup(vi.fn().mockRejectedValueOnce(new Error('Server error')));
  submit();
  await vi.waitFor(() => expect(summary.textContent).toContain('Confirmation is required.'));
  type(email, 'ada@example.test');
  type(confirmation, 'Reviewed');
  submit();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(host.textContent).toContain('Save failed.'));
  expect(summary.textContent).not.toContain('Confirmation is required.');
  type(confirmation, 'Reviewed again');
  await view.form.whenPendingEditsSettled();
  expect(view.form.getValues().confirmation).toBe('Reviewed again');
  expect(host.textContent).toContain('Save failed.');

  submit();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(host.textContent).not.toContain('Save failed.'));
});

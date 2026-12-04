import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
const owners = [];
afterEach(() => { for (const owner of owners.splice(0)) {owner.destroy();} document.body.replaceChildren(); vi.useRealTimers(); });
function open(options = {}, field = { name: 'answer' }) {
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });owners.push(region);
  let form, pending;
  const owner = new View({ tagName: 'form', template: () => '<div data-field></div>', regions: { field: '[data-field]' },
    events: { submit(event) {pending = form.submit(event);} } });
  form = attachFormKit(owner, options);region.show(owner);
  owner.showChildView('field', form.field(field));
  return { form, region, submit() {
    const event = new Event('submit', { bubbles: true, cancelable: true });
    owner.el.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);return pending;
  } };
}
it.each([false, true])('honors formProps submit hooks and top-level overrides=%s', async override => {
  const inherited = { onSubmit: vi.fn(), onSubmitRaw: vi.fn(), onSubmitInvalid: vi.fn() };
  const local = { onSubmit: vi.fn(), onSubmitRaw: vi.fn(), onSubmitInvalid: vi.fn() };
  const { form, submit } = open({ formProps: inherited, ...(override ? local : {}) }, { name: 'answer', validation: 'required' });
  const active = override ? local : inherited;
  await submit();
  expect(active.onSubmitRaw).toHaveBeenCalledTimes(1);
  expect(active.onSubmitInvalid).toHaveBeenCalledTimes(1);
  expect(active.onSubmit).not.toHaveBeenCalled();
  form.setValues({ answer: 'Ready' });await form.whenPendingEditsSettled();
  await submit();
  expect(active.onSubmitRaw).toHaveBeenCalledTimes(2);
  expect(active.onSubmit).toHaveBeenCalledWith({ answer: 'Ready' }, form.node);
  if (override) {for (const hook of Object.values(inherited)) {expect(hook).not.toHaveBeenCalled();}}
});
it('keeps submitting true until both live saves finish', async() => {
  const releases = [];
  const { form, submit } = open({ formProps: { submitBehavior: 'live' }, onSubmit: () => new Promise(resolve => releases.push(resolve)) });
  const first = submit();await vi.waitFor(() => expect(releases).toHaveLength(1));
  const second = submit();await vi.waitFor(() => expect(releases).toHaveLength(2));
  releases[1]();await second;
  expect(form.getFormState().submitting).toBe(true);
  releases[0]();await first;
  expect(form.getFormState().submitting).toBe(false);
});
it('disables editing and ignores duplicate submit events during an ordinary async save', async() => {
  let finish;
  const saved = vi.fn(() => new Promise(resolve => {finish = resolve;}));
  onTestFinished(() => finish?.());
  let duplicate = false;
  const raw = vi.fn(() => {expect(duplicate).toBe(false);});
  const { form, region, submit } = open({ values: { answer: 'Ready' }, onSubmit: saved, onSubmitRaw: raw });
  const input = region.currentView.el.querySelector('input');
  expect(input.disabled).toBe(false);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const pending = submit();
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(attempt));
    await vi.waitFor(() => expect(input.disabled).toBe(true));
    expect(form.getFormState().submitting).toBe(true);
    expect(saved).toHaveBeenLastCalledWith({ answer: 'Ready' }, form.node);
    duplicate = true;
    await submit();
    duplicate = false;
    expect(raw).toHaveBeenCalledTimes(attempt);
    expect(saved).toHaveBeenCalledTimes(attempt);
    expect(input.disabled).toBe(true);
    finish();await pending;
    await vi.waitFor(() => expect(input.disabled).toBe(false));
    expect(region.currentView.el.querySelector('input')).toBe(input);
    expect(form.getFormState().submitting).toBe(false);
  }
});
it('keeps an active live save loading after a validating retry becomes invalid', async() => {
  vi.useFakeTimers();
  let saveDone;
  const checks = [], invalid = vi.fn();
  const { form, submit } = open({ values: { answer: 'good' }, formProps: { submitBehavior: 'live' },
    onSubmit: () => new Promise(resolve => {saveDone = resolve;}), onSubmitInvalid: invalid,
    rules: { slow: node => node.value === 'bad' ? new Promise(resolve => checks.push(resolve)) : true },
  }, { name: 'answer', validation: 'slow', config: { delay: 0 } });
  const first = submit();await vi.advanceTimersByTimeAsync(0);
  expect(saveDone).toBeTypeOf('function');
  await form.node.at('answer').input('bad', false);await vi.advanceTimersByTimeAsync(0);
  expect(checks.length).toBeGreaterThan(0);
  const second = submit();await vi.advanceTimersByTimeAsync(0);
  expect(invalid).not.toHaveBeenCalled();
  checks.splice(0).forEach(resolve => resolve(false));await vi.advanceTimersByTimeAsync(0);await second;
  expect(invalid).toHaveBeenCalledTimes(1);
  expect(form.getFormState().valid).toBe(false);
  expect(form.getFormState().submitting).toBe(true);
  saveDone();await first;
  expect(form.getFormState().submitting).toBe(false);
});
it.each([false, true])('waits for a real pending edit before submit; replace=%s', async replace => {
  vi.useFakeTimers();
  const onSubmit = vi.fn();
  const { form, region, submit } = open({ onSubmit }, { name: 'answer', config: { delay: 1000 } });
  const edit = form.node.at('answer').input('Pending answer');
  const waiting = submit();
  await vi.advanceTimersByTimeAsync(999);
  expect(onSubmit).not.toHaveBeenCalled();
  if (replace) {region.empty();await waiting;}
  await vi.advanceTimersByTimeAsync(1);await edit;await waiting;
  if (replace) {expect(onSubmit).not.toHaveBeenCalled();} else {expect(onSubmit).toHaveBeenCalledWith({ answer: 'Pending answer' }, form.node);}
});

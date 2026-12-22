import { readFileSync } from 'node:fs';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createStore, mountEditor } from './fixtures/store-backed-reference.mjs';
import { testHost, testResource } from './fixtures/test-resources.mjs';

function setup() {
  const store = createStore();
  const host = testHost();
  const save = vi.fn();
  const errors = vi.fn();
  const region = testResource(mountEditor(host, store, save, errors));
  return { store, host, save, errors, region, editor: region.currentView };
}

function type(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

it('keeps the executable reference identical to the shipped guide', () => {
  const guide = readFileSync('guide.md', 'utf8');
  const reference = readFileSync('test/fixtures/store-backed-reference.mjs', 'utf8');
  expect(guide).toContain(`\`\`\`js\n${reference}\`\`\``);
});

it('reorders before projection and retains the edited row, value and control', async() => {
  const { store, host, editor, save, errors } = setup();
  const [a, b] = host.querySelectorAll('.rows input');
  const [aNode, bNode] = editor.list.node.children;
  a.focus();
  // The fact captures the old position on commit, then the store reorders
  // before the observer's queued delivery. Identity must not be positional.
  const facts = [];
  editor.form.observeFieldCommits(fact => facts.push(fact));
  const name = aNode.children[0];
  const receipt = name.on('commit', () => {
    name.off(receipt);
    store.reverse();
    store.update(store.rows[0], 'name', 'Bennett');
  });
  type(a, 'Ada revised');
  a.setSelectionRange(1, 3);
  await editor.form.whenPendingEditsSettled();
  await editor.projection.flush();
  expect(facts.find(fact => fact.source === 'unknown' && fact.node === name)?.path).toEqual(['people', 0, 'name']);
  expect([...host.querySelectorAll('.rows input')]).toEqual([b, a]);
  expect(editor.list.node.children).toEqual([bNode, aNode]);
  expect([b.value, a.value]).toEqual(['Bennett', 'Ada revised']);
  expect(store.rows.map(record => [record.id, record.name])).toEqual([['b', 'Bennett'], ['a', 'Ada revised']]);
  expect([a.selectionStart, a.selectionEnd]).toEqual([1, 3]);
  host.querySelector('button').click();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0]).toEqual({ people: [{ name: 'Bennett' }, { name: 'Ada revised' }], details: { note: 'Call first' } });
  expect(errors).not.toHaveBeenCalled();
});

it('omits inactive values and never echoes incoming programmatic edits', async() => {
  const { store, host, editor, save } = setup();
  const write = vi.spyOn(store, 'update');
  const input = host.querySelector('.rows input');
  input.focus();
  input.setSelectionRange(1, 2);
  store.update(store.rows[1], 'name', 'Bennett');
  store.setShowNote(false);
  await editor.projection.flush();
  await editor.form.whenPendingEditsSettled();
  expect(document.activeElement).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([1, 2]);
  expect(host.querySelector('.note input')).toBeNull();
  expect(editor.form.getValues().details).toEqual({});
  expect(write).toHaveBeenCalledTimes(1);
  host.querySelector('button').click();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].details).toEqual({});
});

it('submits the latest edit immediately and preserves required validation', async() => {
  const { host, store, save, editor } = setup();
  const input = host.querySelector('.rows input');
  type(input, '');
  host.querySelector('button').click();
  await vi.waitFor(() => {
    expect(store.rows[0].name).toBe('');
    expect(editor.form.getFormState().valid).toBe(false);
  });
  expect(save).not.toHaveBeenCalled();
  type(input, 'Now');
  host.querySelector('button').click();
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].people[0].name).toBe('Now');
  expect(store.rows[0].name).toBe('Now');
});

it('cancels store subscription, pending projection and app queue on destruction', async() => {
  const { host, store, editor, region, save, errors } = setup();
  const write = vi.spyOn(store, 'update');
  const input = host.querySelector('.rows input');
  type(input, 'Do not persist');
  await editor.form.whenPendingEditsSettled();
  const projection = editor.projection.request().catch(error => error);
  region.empty();
  expect(await projection).toMatchObject({ name: 'AbortError' });
  store.update(store.rows[1], 'name', 'External');
  await new Promise(resolve => setTimeout(resolve, 40));
  expect(write).toHaveBeenCalledTimes(1);
  expect(store.rows[0].name).toBe('Ada');
  expect(save).not.toHaveBeenCalled();
  expect(errors).not.toHaveBeenCalled();
});

it('keeps one store subscription across an explicit rerender and removes it on teardown', async() => {
  const store = createStore();
  const subscribe = vi.spyOn(store, 'subscribe');
  const host = testHost();
  const region = testResource(mountEditor(host, store, vi.fn()));
  const editor = region.currentView;
  editor.render();
  expect(subscribe).toHaveBeenCalledTimes(1);
  const project = vi.spyOn(editor.projection, 'request');
  store.update(store.rows[0], 'name', 'Changed');
  await editor.projection.flush();
  expect(project).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.rows input').value).toBe('Changed');
  region.empty();
  store.update(store.rows[0], 'name', 'Later');
  expect(project).toHaveBeenCalledTimes(1);
});

it('deliberately discards a queued note edit on hide without removing the stored value', async() => {
  vi.useFakeTimers();
  onTestFinished(() => vi.useRealTimers());
  const { host, store, editor } = setup();
  type(host.querySelector('.note input'), 'Unsaved local edit');
  await vi.advanceTimersByTimeAsync(20);
  await editor.form.whenPendingEditsSettled();
  expect(store.details.note).toBe('Call first');
  store.setShowNote(false);
  await vi.advanceTimersByTimeAsync(20);
  await editor.projection.flush();
  expect(store.details.note).toBe('Call first');
  expect(editor.form.getValues().details).toEqual({});
  store.setShowNote(true);
  await editor.projection.flush();
  expect(host.querySelector('.note input').value).toBe('Call first');
});

it('handles a native submit canceled by destruction without a late save or error', async() => {
  const { host, region, save, errors } = setup();
  type(host.querySelector('.rows input'), 'Canceled');
  host.querySelector('button').click();
  region.empty();
  await new Promise(resolve => setTimeout(resolve, 40));
  expect(save).not.toHaveBeenCalled();
  expect(errors).not.toHaveBeenCalled();
});

it('reports an actual submit failure from the native event handler once', async() => {
  const host = testHost();
  const failure = new Error('Save failed');
  const errors = vi.fn();
  testResource(mountEditor(host, createStore(), () => { throw failure; }, errors));
  host.querySelector('button').click();
  await vi.waitFor(() => expect(errors).toHaveBeenCalledExactlyOnceWith(failure));
});

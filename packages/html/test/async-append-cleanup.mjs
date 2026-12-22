import {html, render, nothing} from '@mnjs/html';
import {asyncAppend} from '@mnjs/html/directives/async-append.js';
import {createRef, ref} from '@mnjs/html/directives/ref.js';

const equal = (actual, expected, reason) => {
  if (!Object.is(actual, expected)) throw new Error(reason);
};
function source() {
  let resolve;
  return {
    [Symbol.asyncIterator]() {
      return {next: () => new Promise(next => { resolve = next; }), return: async () => ({done: true})};
    },
    async push(value) {
      resolve({value, done: false});
      await new Promise(done => setTimeout(done, 0));
    },
  };
}

export async function asyncAppendCleanupRegressions() {
  const root = document.createElement('div');
  document.body.append(root);
  const old = source();
  const next = source();
  const box = createRef();
  const nextBox = createRef();
  const late = source();
  const t = value => html`<div>${value}</div>`;
  const input = (label, target) => html`<input value=${label} ${ref(target)}>`;
  try {
    render(t(asyncAppend(old, label => input(label, box))), root);
    await old.push('first');
    equal(box.value?.value, 'first', 'the appended ref is assigned');
    await old.push('second');
    equal(Array.from(root.querySelectorAll('input'), node => node.value).join(','), 'first,second', 'append order');
    render(t(asyncAppend(next, label => input(label, nextBox))), root);
    equal(box.value?.value, 'second', 'old content stays until the new stream yields');
    await next.push('replacement');
    equal(root.querySelectorAll('input').length, 1, 'new stream replaces previous nodes');
    equal(box.value, undefined, 'outgoing refs are disconnected');
    await old.push('stale');
    equal(nextBox.value?.value, 'replacement', 'late old values are ignored');
    render(t(nothing), root);
    equal(root.querySelector('input'), null, 'rendering nothing removes appended nodes');
    equal(nextBox.value, undefined, 'rendering nothing releases refs');

    render(t(asyncAppend(late, label => input(label, nextBox))), root);
    await late.push('then hidden');
    render(t(nothing), root);
    await late.push('too late');
    equal(root.querySelector('input'), null, 'late yielded values cannot restore hidden content');
  } finally {
    render(nothing, root).setConnected(false);
    root.remove();
  }
}


export async function asyncAppendNothingRegressions() {
  const root = document.createElement('div');
  const box = createRef();
  const current = source();
  const t = value => html`<div>${value}</div>`;
  try {
    render(t(asyncAppend(current, () => html`<input ${ref(box)}>`)), root);
    await current.push('first');
    equal(box.value, root.querySelector('input'), 'the ref belongs to the appended node');
    render(t(nothing), root);
    equal(root.querySelector('input'), null, 'clearing an initial stream removes its DOM');
    equal(box.value, undefined, 'clearing an initial stream releases its ref');
  } finally {
    render(nothing, root).setConnected(false);
  }
}

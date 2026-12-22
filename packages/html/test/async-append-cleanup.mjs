import {html, render, nothing} from '@mnjs/html';
import {asyncAppend} from '@mnjs/html/directives/async-append.js';
import {createRef, ref} from '@mnjs/html/directives/ref.js';

const equal = (actual, expected, reason) => {
  if (!Object.is(actual, expected)) throw new Error(reason);
};
function source() {
  let resolve;
  let closed = false;
  const close = () => {
    closed = true;
    const pending = resolve;
    resolve = undefined;
    pending?.({done: true});
    return {done: true};
  };
  return {
    [Symbol.asyncIterator]() {
      return {
        next: () => closed ? Promise.resolve({done: true}) : new Promise(next => { resolve = next; }),
        return: async () => close(),
      };
    },
    close,
    async push(value) {
      const pending = resolve;
      resolve = undefined;
      if (!pending) throw new Error('Expected a pending iterator request');
      pending({value, done: false});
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
    equal(nextBox.value?.value, 'replacement', 'the replacement ref is preserved');
    equal(Array.from(root.querySelectorAll('input'), node => node.value).join(','), 'replacement', 'late old values cannot append nodes');
    equal(box.value, undefined, 'late old values cannot restore the outgoing ref');
    render(t(nothing), root);
    equal(root.querySelector('input'), null, 'rendering nothing removes appended nodes');
    equal(nextBox.value, undefined, 'rendering nothing releases refs');

    render(t(asyncAppend(late, label => input(label, nextBox))), root);
    await late.push('then hidden');
    render(t(nothing), root);
    await late.push('too late');
    equal(root.querySelector('input'), null, 'late yielded values cannot restore hidden content');
    equal(nextBox.value, undefined, 'late yielded values cannot restore hidden refs');
  } finally {
    old.close();
    next.close();
    late.close();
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
    current.close();
    render(nothing, root).setConnected(false);
  }
}

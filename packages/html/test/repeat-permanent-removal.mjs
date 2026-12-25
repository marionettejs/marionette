import {html, render, nothing} from '@mnjs/html';
import {repeat} from '@mnjs/html/directives/repeat.js';

const equal = (actual, expected, reason) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${reason}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
};

export function repeatMarkerOwnershipRegressions() {
  const root = document.createElement('div');
  document.body.append(root);
  try {
    const list = items => html`<ul>${repeat(items, id => id, id => html`<li>${id}</li>`)}</ul>`;
    render(list([1, 2]), root);
    const ul = root.querySelector('ul');
    const retained = root.querySelectorAll('li')[1];
    render(list([2]), root);
    equal(ul.firstElementChild === retained, true, 'surviving row identity');
    render(list([]), root);
    render(list([1, 2, 3]), root);
    const middle = ul.children[1];
    const fullRangeSize = ul.childNodes.length;
    render(list([4, 2, 5]), root);
    equal([...ul.children].map(row => row.textContent), ['4', '2', '5'],
      'non-contiguous replacement preserves order');
    equal(ul.children[1] === middle, true, 'non-contiguous replacement preserves surviving identity');
    equal(ul.childNodes.length, fullRangeSize, 'both map-based removals clear their end markers');
    render(list([]), root);
    equal(ul.childNodes.length, 1, 'clearing the replacement leaves only the container marker');
    const counts = [];
    for (let index = 0; index < 20; index++) {
      render(list([1, 2, 3, 4, 5]), root);
      render(list([]), root);
      counts.push(ul.childNodes.length);
    }

    equal(counts.every(count => count === 1), true, 'no marker accumulation');
  } finally {
    render(nothing, root);
    root.remove();
  }
}

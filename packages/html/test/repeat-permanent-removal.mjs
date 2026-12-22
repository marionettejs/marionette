import {html, render, nothing} from '@mnjs/html';
import {AsyncDirective, Directive, directive} from '@mnjs/html/async-directive.js';
import {insertPart, removePart} from '@mnjs/html/directive-helpers.js';
import {guard} from '@mnjs/html/directives/guard.js';
import {repeat} from '@mnjs/html/directives/repeat.js';
import {until} from '@mnjs/html/directives/until.js';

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

    const span = document.createElement('span');
    const bounded = document.createElement('div');
    bounded.append(span);
    const boundedPart = render('', bounded, {renderBefore: span});
    removePart(boundedPart);
    equal(bounded.firstChild === span, true, 'borrowed renderBefore anchor is preserved');

    let templatePart;
    const capture = directive(class extends Directive {
      render() { return ''; }
      update(part) { templatePart = part; return ''; }
    });
    render(html`<b>${capture()}<i>anchor</i></b>`, root);
    const anchor = root.querySelector('i');
    removePart(templatePart);
    equal(root.querySelector('i') === anchor, true, 'template sibling used as an end anchor is preserved');

    const moved = document.createElement('div');
    const destination = render('', moved);
    render(nothing, root);
    render(html`<b>${capture()}<i>moved anchor</i></b>`, root);
    const movedAnchor = root.querySelector('i');
    insertPart(destination, undefined, templatePart);
    equal(moved.contains(movedAnchor), true, 'reparenting preserves the existing range');
    removePart(templatePart);
    equal(moved.contains(movedAnchor), true, 'reparenting does not take ownership of a borrowed anchor');
    equal(counts, counts.map(() => 1), 'repeat clears both owned markers on every removal');
  } finally {
    render(nothing, root).setConnected(false);
    root.remove();
  }
}


export async function repeatAsyncDisposalRegressions() {
  const root = document.createElement('div');
  document.body.append(root);
  try {
    const disconnected = [];
    const reconnected = [];
    const tracked = directive(class extends AsyncDirective {
      render(id) { this.id = id; return id; }
      disconnected() { disconnected.push(this.id); }
      reconnected() { reconnected.push(this.id); }
    });
    const tracks = items => html`<div>${repeat(items, id => id, id => guard([id], () => tracked(id)))}</div>`;
    const rootPart = render(tracks([1, 2]), root);
    render(tracks([2]), root);
    equal(disconnected, [1], 'permanently removed wrapper-owned directive disconnects immediately');
    rootPart.setConnected(false);
    rootPart.setConnected(true);
    equal(disconnected, [1, 2], 'temporary detachment disconnects surviving directives');
    equal(reconnected, [2], 'removed directive must not reconnect');

    render(tracks([]), root);
    disconnected.length = 0;
    reconnected.length = 0;
    render(tracks([1, 2, 3]), root);
    render(tracks([4, 2, 5]), root);
    equal(root.querySelector('div').textContent, '425', 'non-contiguous replacement renders all remaining rows');
    equal(disconnected, [1, 3], 'both map-based removals disconnect their directives immediately');
    rootPart.setConnected(false);
    rootPart.setConnected(true);
    equal(disconnected.slice(2).sort(), [2, 4, 5], 'temporary detachment disconnects only current directives');
    equal(reconnected.sort(), [2, 4, 5], 'permanently removed directives never reconnect');

    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const promises = items => html`<p>${repeat(items, id => id, () => until(pending, 'waiting'))}</p>`;
    render(promises([1]), root);
    render(promises([]), root);
    finish('late');
    await pending;
    await new Promise(resolve => setTimeout(resolve, 0));
    equal(root.querySelector('p').textContent, '', 'late until cannot write to the removed item');

  } finally {
    render(nothing, root).setConnected(false);
    root.remove();
  }
}

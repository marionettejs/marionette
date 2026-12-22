import {html, render, nothing, noChange} from '@mnjs/html';
import {classMap} from '@mnjs/html/directives/class-map.js';
import {styleMap} from '@mnjs/html/directives/style-map.js';
import {keyed} from '@mnjs/html/directives/keyed.js';
import {until} from '@mnjs/html/directives/until.js';

export function attributeMapTransitionRegressions(only) {
  const root = document.createElement('div');
  document.body.append(root);
  const fixtures = [
    {
      name: 'class',
      template: value => html`<div class=${value}></div>`,
      withStatic: value => html`<div class="static ${value} suffix"></div>`,
      initial: () => classMap({base: true}),
      updated: () => classMap({base: true, active: true}),
      primitive: ' base ',
      changed: div => div.classList.contains('active'),
    },
    {
      name: 'style',
      template: value => html`<div style=${value}></div>`,
      withStatic: value => html`<div style="display:block;${value}overflow:hidden;"></div>`,
      initial: () => styleMap({}),
      updated: () => styleMap({color: 'red'}),
      primitive: '',
      changed: div => div.style.color === 'red',
    },
  ];
  try {
    for (const fixture of fixtures) {
      if (only && fixture.name !== only) continue;
      for (const template of [fixture.template, fixture.withStatic]) {
        render(template(fixture.initial()), root);
        const div = root.firstElementChild;
        const original = div.getAttribute(fixture.name);
        render(template(fixture.updated()), root);
        if (!fixture.changed(div)) throw new Error(`${fixture.name}: incremental map update did not run`);
        const updated = div.getAttribute(fixture.name);
        render(template(noChange), root);
        if (div.getAttribute(fixture.name) !== updated) {
          throw new Error(`${fixture.name}: noChange should preserve the updated DOM`);
        }
        render(template(fixture.primitive), root);
        if (div.getAttribute(fixture.name) !== original) {
          throw new Error(`${fixture.name}: the exact original attribute must be restored`);
        }
      }
    }
  } finally {
    render(nothing, root).setConnected(false);
    root.remove();
  }
}

export async function attributeNoChangeRegressions() {
  const root = document.createElement('div');
  document.body.append(root);
  const equal = (actual, expected, reason) => {
    if (!Object.is(actual, expected)) throw new Error(reason);
  };
  let settle;
  const pending = new Promise(resolve => { settle = resolve; });
  const direct = value => html`<input class="static ${value}" .value="pre${value}">`;
  const deferred = value => html`<a class="btn ${until(value)}" href="/users/${until(value)}"></a>`;
  const key = (id, value) => html`<div class="static ${keyed(id, value)}"></div>`;
  try {
    render(direct(noChange), root);
    equal(root.firstElementChild.getAttribute('class'), 'static ', 'first noChange writes static class text');
    equal(root.firstElementChild.value, 'pre', 'first noChange writes static property text');
    render(deferred(pending), root);
    const link = root.firstElementChild;
    equal(link.getAttribute('class'), 'btn ', 'pending until writes static class text');
    equal(link.getAttribute('href'), '/users/', 'pending until writes static href text');
    settle('loaded');
    await pending;
    await new Promise(resolve => setTimeout(resolve, 0));
    equal(link.getAttribute('class'), 'btn loaded', 'resolved until updates class');
    equal(link.getAttribute('href'), '/users/loaded', 'resolved until updates href');
    render(key(1, 'old'), root);
    const div = root.firstElementChild;
    render(key(1, noChange), root);
    equal(div.getAttribute('class'), 'static old', 'same-key noChange retains the value');
    render(key(2, noChange), root);
    equal(div.getAttribute('class'), 'static ', 'new-key noChange clears the old value');
    // The map updates its existing DOM even when keyed invalidates the slot.
    const assertClasses = (expected, reason) => {
      equal([...div.classList].sort().join(' '), expected, reason);
    };
    render(key(3, classMap({a: true, b: true, c: true})), root);
    assertClasses('a b c static', 'initial keyed class map');
    render(key(4, classMap({a: true, b: true, c: true})), root);
    assertClasses('a b c static', 'new key retains unchanged classes');
    render(key(5, classMap({c: true, b: true, a: true})), root);
    assertClasses('a b c static', 'new key retains reordered classes');
    render(key(5, classMap({a: true, d: true})), root);
    assertClasses('a d static', 'incremental class update');
    render(key(6, classMap({a: true, d: true})), root);
    assertClasses('a d static', 'new key retains previously updated classes');
    render(key(6, classMap({a: true, d: true})), root);
    assertClasses('a d static', 'same key retains unchanged classes');
    render(key(7, noChange), root);
    equal(div.getAttribute('class'), 'static ', 'new-key noChange clears map classes');
  } finally {
    settle('loaded');
    render(nothing, root).setConnected(false);
    root.remove();
  }
}

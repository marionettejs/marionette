import {html, render, nothing, noChange} from '@mnjs/html';
import {classMap} from '@mnjs/html/directives/class-map.js';
import {styleMap} from '@mnjs/html/directives/style-map.js';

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


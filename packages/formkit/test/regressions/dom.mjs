// Shared public mounting apparatus for the projection regression peer fixtures.
import {JSDOM} from 'jsdom';
import {openForm} from '../fixtures/native-form-consumer.mjs';
export function setupProjectionDom() {
  const dom = new JSDOM('<body><main></main>',{url: 'http://localhost'});
  for (const key of ['window','document','Document','ShadowRoot','Node','Element','HTMLElement','SVGElement','HTMLInputElement','HTMLFormElement','Event','CustomEvent','MutationObserver','getComputedStyle']) {globalThis[key] = dom.window[key];}
  Object.defineProperty(globalThis,'navigator',{value: dom.window.navigator,configurable: true});
  return dom;
}
export const settle = ()=>new Promise(resolve=>setTimeout(resolve,20));

export function showProjectionForm(api, Marionette, host, schema, data, options) {
  const {kit, owner, region} = openForm(api, Marionette, { ...options, host });
  try {
    const fragment = kit.schema(schema, {data});
    owner.showChildView('fields', fragment);
    return {kit, owner, region, fragment};
  } catch (error) {
    region.destroy();
    throw error;
  }
}

export async function mountProjectionReference(arm, host, schema, data = {}) {
  if (arm !== 'experiment') {throw new Error('Package lifetime guard uses the actual built package');}
  const api = await import(process.env.FORMKIT_LIFETIME_ENTRY ?? new URL('../../dist/index.js', import.meta.url).href);
  const Marionette = await import('marionette');
  let created = 0, destroyed = 0, submitted = 0, invalid = 0;
  const nodes = [], capture = value => {created++; nodes.push(value); value.on('destroyed', () => destroyed++);};
  const {kit, region, fragment} = showProjectionForm(api, Marionette, host, schema, data, {
    plugins: [capture], config: {delay: 0},
    onSubmit: () => {submitted++;}, onSubmitInvalid: () => {invalid++;},
  });
  await settle();
  return {
    node: kit.node, nodes, counts: () => ({created, destroyed, submitted, invalid}),
    destroy: () => region.destroy(),
    async update(next) {fragment.updateData(next); await settle();},
    async submit() {await kit.submit(new Event('submit', {cancelable: true})); await settle();},
  };
}

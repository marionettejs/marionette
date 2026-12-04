import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {openForm} from './native-form-consumer.mjs';

const dom = new JSDOM('<body></body>', {url: 'https://consumer.example.test/'});
for (const key of ['window','document','Node','Element','HTMLElement','HTMLInputElement','HTMLFormElement','Event','CustomEvent','MutationObserver','getComputedStyle']) {globalThis[key] = dom.window[key];}
const require = createRequire(import.meta.url);
const formats = {
  esm: {api: await import('@mnjs/formkit'), runtime: await import('marionette')},
  cjs: {api: require('@mnjs/formkit'), runtime: require('marionette')},
};
const results = [];
try {
  for (const [source, target, mode] of [
    ['esm','esm','direct'], ['cjs','cjs','direct'],
    ...['direct','reprepare','scope'].flatMap(path => [['esm','cjs',path], ['cjs','esm',path]]),
  ]) {
    const producer = formats[source].api, {api, runtime} = formats[target];
    let validations = 0, extraPlugins = 0;
    const updates = [], changes = [];
    const prepared = producer.defaultConfig({
      rules: {checked: ({value}) => {validations++;return value !== '';}},
      plugins: [node => {if (node.props.type === 'text') {extraPlugins++;}}],
    });
    const settings = mode === 'reprepare' ? api.defaultConfig(prepared) : mode === 'scope' ?
      api.formOptionsForScope(await api.prepareFormKitScope({config: prepared})) : prepared;
    const host = document.body.appendChild(document.createElement('main'));
    let region;
    try {
      const form = openForm(api, runtime, {...settings, host, values: {answer: 'Initial'}});
      region = form.region;
      const {kit, owner} = form;
      owner.showChildView('fields', kit.field({name: 'answer', validation: 'checked', config: {delay: 0},
        onUpdateModelValue: value => updates.push(value), onChange: value => changes.push(value)}));
      const node = kit.node.at('answer');
      await node.ledger.settled('validating');await new Promise(resolve => setTimeout(resolve, 0));
      const initial = {validations, updates: updates.length, changes: changes.length, extraPlugins};
      const input = host.querySelector('input');
      input.value = 'Edited';input.dispatchEvent(new Event('input', {bubbles: true}));
      await kit.whenPendingEditsSettled();await node.ledger.settled('validating');
      await new Promise(resolve => setTimeout(resolve, 0));
      results.push({source, target, mode, initial, validations, updates, changes, values: kit.getValues()});
    } finally {try {region?.destroy();} finally {host.remove();}}
  }
  const controls = results.filter(result => result.source === result.target);
  for (const control of controls) {assert.ok(control.initial.validations > 0);assert.equal(control.validations, control.initial.validations + 1);}
  const expected = results.map(({source, target, mode}) => {
    const control = controls.find(result => result.target === target);
    return {source, target, mode, initial: {...control.initial, updates: 0, changes: 0, extraPlugins: 1},
      validations: control.validations, updates: ['Edited'], changes: ['Edited'], values: {answer: 'Edited'}};
  });
  assert.deepEqual(results, expected, 'prepared defaults must install validation and binding plugins once across public build formats');
  console.log(JSON.stringify({passed: true, entry: 'packed public import/require', results}));
} finally {dom.window.close();}

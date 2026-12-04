import {Region, View} from 'marionette';
import {attachFormKit} from '@mnjs/formkit';

const receipt = window.receipt = {changes: [], fieldChanges: [], nativeChanges: [], submissions: [], releases: [], destroyedEditors: 0};
class Record {
  describe() {return 'Prototype method';}
}
const Editor = View.extend({template: () => '<input id="hosted-editor" value="Original editor">', onDestroy() {receipt.destroyedEditors++;}});
const owner = new View({tagName: 'form',
  template: () => '<div data-fields></div><div data-future></div><button id="save" type="submit">Save</button>',
  regions: {fields: '[data-fields]', future: '[data-future]'},
  events: {submit(event) {receipt.pending = form.submit(event);}},
});
const form = attachFormKit(owner, {values: {answer: 'Original'}, onSubmit(values) {
  receipt.submissions.push(values);
  return new Promise(resolve => receipt.releases.push(resolve));
}});
owner.on('form:change', values => receipt.changes.push(values));
const root = new Region({el: document.querySelector('#host')});root.show(owner);
const panel = owner.showChildView('fields', form.schema([
  {$formkit: 'text', name: 'answer', id: 'answer', value: 'Original', config: {delay: 80},
    onChange: value => receipt.fieldChanges.push(value), attrs: {onChange: event => receipt.nativeChanges.push(event.type)}},
  {$el: 'output', attrs: {id: 'derived'}, children: '$wrap($values.answer).label'},
  {$el: 'output', attrs: {id: 'implicit-token'}, children: '$constructor'},
  {$el: 'output', attrs: {id: 'explicit-method'}, children: '$toString() + "/" + $record.describe() + "/" + $record.label.toUpperCase()'},
  {$cmp: 'Editor'},
], {data: {wrap: label => ({label}), toString: () => 'Explicit', record: Object.assign(new Record(), {label: 'string method'})}, views: {Editor}}));
Object.assign(receipt, {
  form, panel,
  async verifyAcquisitionCleanup(mode) {
    let clicked = 0, disposed = 0, destroyed = 0, button;
    const target = document.body.appendChild(document.createElement('main'));
    const region = new Region({el: target});
    const view = new View({tagName: 'form', template: () => '<div data-target></div>', regions: {target: '[data-target]'}});
    const kit = attachFormKit(view, {components: {Action({host}) {
      const click = () => {clicked++;};
      button = document.createElement('button');button.addEventListener('click', click);host.append(button);
      return {destroy() {button.removeEventListener('click', click);button.remove();disposed++;}};
    }}});
    region.show(view);
    const spec = {name: 'probe', help: 'Help', onNode(node) {node.on('destroyed', () => {destroyed++;});}};
    const contents = [{$cmp: 'Action'}, {$cmp: 'Missing'}];
    const sectioned = {...spec, sectionsSchema: {help: {$el: 'div', children: contents}}};
    const child = mode === 'field' ? kit.field(sectioned) : mode === 'projected-field' ? kit.schema({$formkit: 'text', ...sectioned}) :
      kit.schema([{$formkit: 'text', ...spec}, ...contents]);
    try {
      let error;
      try {view.showChildView('target', child);} catch (failure) {error = failure.message;}
      button?.click();await kit.whenPendingEditsSettled();
      return {error, buttonCreated: !!button, childNodes: child.el.childNodes.length, coreChildren: kit.node.children.length, clicked, disposed, destroyed};
    } finally {region.destroy();target.remove();}
  },
  restore(method) {
    const input = document.querySelector('#answer');input.value = 'Pending';input.dispatchEvent(new Event('input', {bubbles: true}));
    if (method === 'reset') {form.reset();} else {form.node.at('answer').input('Original', false);}
  },
  async clearPendingErrors(method) {
    form.setErrors([], {future: ['Obsolete error']});form[method]();
    owner.showChildView('future', form.field({name: 'future', id: 'future'}));
    await form.whenPendingEditsSettled();
  },
  destroy() {root.destroy();},
});

import {afterEach, expect, it} from 'vitest';
import {DomApi, createMarionette} from 'marionette';
import {attachFormKit} from '@mnjs/formkit';
import {openForm} from '../fixtures/native-form-consumer.mjs';

const owners = [];
afterEach(() => {
  for (const view of owners.splice(0).reverse()) {view.destroy();}
  document.body.replaceChildren();
});
function styled(styles, runtime = createMarionette()) {
  const host = document.body.appendChild(document.createElement('main'));
  const {kit, owner, region} = openForm({attachFormKit}, runtime, {host, runtime});
  owners.push(region);
  const fragment = owner.showChildView('fields', kit.schema(
    {$el: 'button', attrs: {style: '$styles'}, children: 'Styled'}, {data: {styles}},
  ));
  return {fragment, region, button: owner.el.querySelector('button')};
}
it('retains completed style removals when a later style membership test throws', () => {
  const primary = new Error('later style membership');
  const {fragment, button} = styled({color: 'red', backgroundColor: 'blue'});
  const next = new Proxy({}, {has(_target, key) {if (key === 'backgroundColor') {throw primary;} return false;}});
  expect(() => fragment.updateData({styles: next})).toThrow(primary);
  expect(button.style.color).toBe('');expect(button.style.backgroundColor).toBe('blue');
});
it('applies custom-property removal before later membership failures through the owning receiver', () => {
  const primary = new Error('membership');const calls = [];let recording = false;
  const runtime = createMarionette();
  runtime.View.setDomApi({setAttributes(element, attrs) {
    expect(this).toBe(runtime.View.prototype.Dom);
    if (recording && element.localName === 'button' && 'style' in attrs) {calls.push('write');}
    return DomApi.setAttributes.call(this, element, attrs);
  }});
  const {fragment, button} = styled({'--tone': '1', backgroundColor: 'blue'}, runtime);recording = true;
  const next = new Proxy({}, {has(_target, key) {calls.push('has:' + String(key));if (key === 'backgroundColor') {throw primary;} return false;}});
  expect(() => fragment.updateData({styles: next})).toThrow(primary);
  expect(calls).toEqual(['has:--tone', 'write', 'has:backgroundColor']);
  expect(button.style.getPropertyValue('--tone')).toBe('');expect(button.style.backgroundColor).toBe('blue');
});
it('retains removals before later entry getters fail without partially applying those entries', () => {
  const primary = new Error('style getter');const {fragment, button, region} = styled({color: 'red', backgroundColor: 'blue'});let failing = true;
  // Dependency capture may read first; fail only after normalization's removal.
  const next = {get backgroundColor() {if (failing && button.style.color === '') {throw primary;} return 'green';}};
  try {
    expect(() => fragment.updateData({styles: next})).toThrow(primary);
    expect(button.style.color).toBe('');expect(button.style.backgroundColor).toBe('blue');
  } finally {failing = false;}
  // End the deliberately failing producer; this is not a retry/recovery contract.
  region.destroy();
});
it('does not allocate or write a style normalizer for equal declared styles', () => {
  let creates = 0, writes = 0;
  const runtime = createMarionette();
  runtime.View.setDomApi({
    createElement(tag) {creates++;return DomApi.createElement.call(this, tag);},
    setAttributes(element, attrs) {if ('style' in attrs) {writes++;} return DomApi.setAttributes.call(this, element, attrs);}
  });
  const {fragment, button} = styled({color: 'red', '--tone': '1'}, runtime);const previous = {creates, writes};
  fragment.updateData({styles: {color: 'red', '--tone': '1'}});
  expect({creates, writes}).toEqual(previous);expect(button.style.color).toBe('red');expect(button.style.getPropertyValue('--tone')).toBe('1');
});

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

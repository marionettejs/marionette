import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

function fixture(options) {
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({ el: host });
  const owner = new View({
    tagName: 'form',
    template: () => '<div class="field"></div>',
    regions: { field: '.field' },
  });
  const form = attachFormKit(owner, options);
  region.show(owner);
  owner.showChildView('field', form.field({ name: 'answer', config: { delay: 1000 } }));
  const destroy = () => {region.destroy();host.remove();};
  return { form, region, destroy };
}

it('prevents native navigation with no submit callback', async () => {
  const nativeSubmit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {});
  const { form, destroy } = fixture();
  try {
    const event = new Event('submit', { cancelable: true });
    await form.submit(event);
    expect(event.defaultPrevented).toBe(true);
    expect(nativeSubmit).not.toHaveBeenCalled();
  } finally {destroy();}
});

it('cancels a submit that is waiting on an edit when the form is replaced', async () => {
  const onSubmit = vi.fn();
  const { form, region, destroy } = fixture({ onSubmit });
  try {
    const event = new Event('submit', { cancelable: true });
    const field = form.node.at('answer');
    expect(field).toBeDefined();
    const edit = field.input('Still pending');
    expect(field.value).not.toBe('Still pending');
    const submission = form.submit(event);
    region.empty();
    await submission;
    expect(event.defaultPrevented).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(form.node.children).toHaveLength(0);
    await edit;
  } finally {destroy();}
});

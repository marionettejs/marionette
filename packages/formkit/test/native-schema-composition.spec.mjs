import { expect, it, vi } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';

it('mixes a conditional schema fragment and a direct field in ordinary Regions and one submit', async () => {
  const submitted = vi.fn();
  const fragment = [
    { $formkit: 'text', name: 'reason', if: '$ask', validation: 'required', config: {delay: 75} },
  ];
  const Form = View.extend({
    tagName: 'form',
    template: ()=>'<div class="reason"></div><div class="note"></div>',
    regions: {reason: '.reason', note: '.note'},
    events: {submit: 'save'},
    initialize() {
      this.form = attachFormKit(this,{onSubmit: submitted});
      this.clinical = this.form.group('clinical');
    },
    onRender() {
      this.showChildView('reason',this.clinical.schema(fragment,{data: {ask: true}}));
      this.showChildView('note',this.clinical.field({name: 'note',config: {delay: 100}}));
    },
    save(event) {this.pending = this.form.submit(event);},
  });
  const el = document.createElement('div'), root = new Region({el});
  document.body.append(el);
  try {
    const form = new Form();
    root.show(form);
    const reason = form.getChildView('reason');
    const note = form.getChildView('note');
    const noteInput = note.el.querySelector('input');
    const edit = (input,value) => {input.value = value;input.dispatchEvent(new Event('input',{bubbles: true}));};
    edit(reason.el.querySelector('input'),'discarded when hidden');
    edit(noteInput,'preserve sibling draft');
    noteInput.focus();
    reason.updateData({ask: false});
    expect(reason.el.querySelector('input')).toBeNull();
    expect(form.form.node.at('clinical.reason')).toBeUndefined();
    expect(document.activeElement).toBe(noteInput);
    form.el.dispatchEvent(new Event('submit',{bubbles: true,cancelable: true}));
    await form.pending;
    expect(submitted.mock.calls[0][0]).toEqual({clinical: {note: 'preserve sibling draft'}});
    reason.updateData({ask: true});
    edit(reason.el.querySelector('input'),'clinically needed');
    form.el.dispatchEvent(new Event('submit',{bubbles: true,cancelable: true}));
    await form.pending;
    expect(submitted.mock.calls[1][0]).toEqual({clinical: {note: 'preserve sibling draft',reason: 'clinically needed'}});
    form.getRegion('reason').empty();
    expect(form.form.node.at('clinical.reason')).toBeUndefined();
    expect(document.activeElement).toBe(noteInput);
    expect(form.getChildView('note')).toBe(note);
  } finally {root.destroy();el.remove();}
});

it('lets Marionette destroy a custom View embedded in a conditional schema branch', () => {
  const destroyed = vi.fn(), attached = vi.fn();
  const Editor = View.extend({template: ()=>'<p>Custom editor</p>', onAttach: attached, onDestroy: destroyed});
  const Form = View.extend({
    tagName: 'form',
    template: ()=>'<section class="layout"></section>',
    regions: {layout: '.layout'},
    initialize() {this.form = attachFormKit(this,{});},
    onRender() {
      const layout = this.form.schema([{if: '$enabled', then: {$cmp: 'Editor'}}], {data: {enabled: true},views: {Editor}});
      this.showChildView('layout',layout);
    },
  });
  const el = document.createElement('div'), root = new Region({el});
  document.body.append(el);
  try {
    const form = new Form();
    root.show(form);
    const layout = form.getChildView('layout');
    expect(el.textContent).toContain('Custom editor');
    expect(attached).toHaveBeenCalledTimes(1);
    layout.updateData({enabled: false});
    expect(el.textContent).not.toContain('Custom editor');
    expect(destroyed).toHaveBeenCalledTimes(1);
    layout.updateData({enabled: true});
    expect(attached).toHaveBeenCalledTimes(2);
    root.empty();
    expect(destroyed).toHaveBeenCalledTimes(2);
  } finally {root.destroy();el.remove();}
});

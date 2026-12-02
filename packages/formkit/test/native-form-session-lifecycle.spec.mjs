import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { testHost, testResource } from './fixtures/test-resources.mjs';

it('reinitializes recreated field values when the owning form View rerenders', async() => {
  const host = testHost();
  const region = testResource(new Region({ el: host }));
  const owner = testResource(new View({ tagName: 'form', template: () => '<div data-field></div>', regions: { field: '[data-field]' } }));
  const form = attachFormKit(owner, { values: { answer: 'Initial' } });
  owner.on('render', () => owner.showChildView('field', form.field({ name: 'answer', defaultValue: 'Declared default', config: { delay: 0 } })));
  region.show(owner);
  const previous = form.node.at('answer'), input = host.querySelector('input');
  expect(input.value).toBe('Initial');
  input.value = 'Edited';input.dispatchEvent(new Event('input', { bubbles: true }));
  await form.whenPendingEditsSettled();
  expect(form.getValues()).toEqual({ answer: 'Edited' });
  owner.render();await form.whenPendingEditsSettled();
  expect(form.node.at('answer')).not.toBe(previous);
  expect(host.querySelector('input')).not.toBe(input);
  expect(host.querySelector('input').value).toBe('Declared default');
  expect(form.getValues()).toEqual({ answer: 'Declared default' });
});

it.each(['direct field', 'schema fragment', 'nested schema fragment'])(
  'emits the root mounted only when the form View attaches: %s',
  async mode => {
    const formHost = document.createElement('main');
    const childHost = document.createElement('aside');
    document.body.append(formHost, childHost);
    const formRegion = new Region({ el: formHost });
    const childRegion = new Region({ el: childHost });
    const owner = new View({
      tagName: 'form',
      template: () => '<div class="field-slot"></div>',
      regions: { field: '.field-slot' },
    });

    try {
      const form = attachFormKit(owner);
      const mounted = [];
      form.node.on('mounted', event => {
        if (event.origin === form.node) {
          mounted.push(['form', owner.el.isConnected]);
        }
      });
      const child = mode === 'direct field' ?
        form.field({ name: 'notes' }) :
        form.schema([{ $formkit: 'text', name: 'notes' }]);
      owner.render();
      const nested = mode === 'nested schema fragment';
      (nested ? owner.getRegion('field') : childRegion).show(child);
      form.node.at('notes').on('mounted', () => {
        mounted.push(['notes', child.el.querySelector('input').isConnected]);
      });

      await Promise.resolve();
      expect(mounted).toEqual(nested ? [] : [['notes', true]]);
      formRegion.show(owner);
      await Promise.resolve();
      expect(mounted).toEqual(nested ? [['form', true], ['notes', true]] : [['notes', true], ['form', true]]);

      formRegion.detachView();
      formRegion.show(owner);
      await Promise.resolve();
      expect(mounted).toHaveLength(2);
    } finally {
      formRegion.destroy();
      childRegion.destroy();
      owner.destroy();
      formHost.remove();
      childHost.remove();
    }
  },
);

it('cancels a native projection when its View is destroyed during a read', async() => {
  const host = document.createElement('main');
  document.body.append(host);
  const region = new Region({ el: host });
  const owner = new View({ tagName: 'form', template: false });

  try {
    const form = attachFormKit(owner, { values: { notes: 'original' } });
    region.show(owner);
    let reads = 0;
    const projection = form.createValueProjection({
      read() {
        reads++;
        owner.destroy();
        return { notes: 'never written' };
      },
    });
    await expect(projection.request()).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(1);
    expect(projection.disposed).toBe(true);
    await expect(projection.request()).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(1);
  } finally {
    region.destroy();
    host.remove();
  }
});


it('releases the session even if the owning View removes its before:destroy listeners', async() => {
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });
  const owner = new View({
    tagName: 'form',
    template: () => '<div class="field"></div>',
    regions: { field: '.field' },
  });
  try {
    const form = attachFormKit(owner);
    region.show(owner);
    owner.showChildView('field', form.field({ name: 'notes' }));
    const note = form.node.at('notes');
    const destroyed = [];
    note.on('destroyed', () => destroyed.push(note));
    const projection = form.createValueProjection({ read: () => ({ notes: 'never written' }) });
    owner.off('before:destroy');
    region.empty();
    expect(destroyed).toEqual([note]);
    expect(projection.disposed).toBe(true);
    await expect(projection.request()).rejects.toMatchObject({ name: 'AbortError' });
    expect(form.node.children).toHaveLength(0);
  } finally {region.destroy();host.remove();}
});

it('does not expose session cancellation or write overrides to native callers', async() => {
  const host = document.body.appendChild(document.createElement('main'));
  const region = new Region({ el: host });
  const owner = new View({ tagName: 'form', template: () => '<div data-field></div>', regions: { field: '[data-field]' } });
  try {
    const form = attachFormKit(owner, { values: { notes: 'original' } });
    region.show(owner); owner.showChildView('field', form.field({ name: 'notes' }));
    const controller = new AbortController(); controller.abort();
    let reads = 0;
    const projection = form.createValueProjection({
      read() { reads++; return { notes: 'projected' }; },
    }, { signal: controller.signal, setValues() { throw Error('Private session override was exposed'); } });
    await projection.request();
    expect(reads).toBe(1); expect(projection.disposed).toBe(false);
    expect(form.getValues()).toEqual({ notes: 'projected' });
    expect(host.querySelector('input').value).toBe('projected');
  } finally {region.destroy();owner.destroy();host.remove();}
});

it('publishes native form hooks and listeners on their owning View only', async() => {
  const Profile = View.extend({
    tagName: 'form',
    template: () => '<div class="email"></div>',
    regions: { email: '.email' },
    initialize({ values }) {
      this.eventsSeen = [];
      this.form = attachFormKit(this, { values });
    },
    onRender() {
      this.showChildView('email', this.form.field({ name: 'email' }));
    },
    onFormChange(values, state, info) {
      this.eventsSeen.push(['change', values, state, info]);
    },
    onFormState(state) {
      this.eventsSeen.push(['state', state]);
    },
  });
  const firstHost = document.body.appendChild(document.createElement('main'));
  const secondHost = document.body.appendChild(document.createElement('aside'));
  const firstRegion = new Region({ el: firstHost });
  const secondRegion = new Region({ el: secondHost });
  const first = new Profile({ values: { email: 'one@example.test' } });
  const second = new Profile({ values: { email: 'two@example.test' } });
  const changes = [];

  try {
    firstRegion.show(first);
    secondRegion.show(second);
    await first.form.whenPendingEditsSettled();
    await second.form.whenPendingEditsSettled();
    first.eventsSeen.length = 0;
    second.eventsSeen.length = 0;
    first.on('form:change', (...args) => changes.push(args));

    first.form.setValues({ email: 'updated@example.test' }, { source: 'profile' });
    const state = first.form.getFormState();
    expect(first.eventsSeen).toEqual([
      ['change', { email: 'updated@example.test' }, state, { source: 'profile' }],
      ['state', state],
    ]);
    expect(changes).toEqual([[{ email: 'updated@example.test' }, state, { source: 'profile' }]]);
    expect(second.eventsSeen).toEqual([]);
    expect(second.form.getValues()).toEqual({ email: 'two@example.test' });

    first.eventsSeen.length = 0;
    first.form.setValues({ email: 'silent@example.test' }, { notify: false });
    expect(first.form.getValues()).toEqual({ email: 'silent@example.test' });
    expect(changes).toHaveLength(1);
    expect(first.eventsSeen).toEqual([['state', first.form.getFormState()]]);

    first.eventsSeen.length = 0;
    firstRegion.empty();
    first.form.setValues({ email: 'retired@example.test' });
    await Promise.resolve();
    expect(first.eventsSeen).toEqual([]);
    expect(changes).toHaveLength(1);
    expect(first.form.node.children).toHaveLength(0);
    expect(second.form.getValues()).toEqual({ email: 'two@example.test' });
  } finally {
    firstRegion.destroy();
    secondRegion.destroy();
    first.destroy();
    second.destroy();
    firstHost.remove();
    secondHost.remove();
  }
});

it('routes native form events through normal Region childViewEvents until detach', async() => {
  const changes = [], states = [];
  const Parent = View.extend({
    template: () => '<div class="profile"></div>',
    regions: { profile: '.profile' },
    childViewEvents: {
      'form:change': 'profileChanged',
      'form:state': 'profileStateChanged',
    },
    profileChanged(values, state, info) {changes.push({ values, state, info });},
    profileStateChanged(state) {states.push(state);},
  });
  const host = document.body.appendChild(document.createElement('main'));
  const root = new Region({ el: host });
  const parent = new Parent();
  const child = new View({ tagName: 'form', template: () => '<div class="field"></div>', regions: { field: '.field' }});
  const form = attachFormKit(child);
  try {
    root.show(parent);
    parent.showChildView('profile', child);
    child.showChildView('field', form.field({ name: 'name', config: { delay: 5 } }));
    await form.whenPendingEditsSettled();
    changes.length = states.length = 0;
    const input = host.querySelector('input');
    input.value = 'Edited';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await form.whenPendingEditsSettled();
    expect(changes.map(event => [event.values, event.info])).toEqual([[{ name: 'Edited' }, { source: 'user' }]]);
    expect(states.at(-1)).toEqual(form.getFormState());

    changes.length = states.length = 0;
    expect(parent.getRegion('profile').detachView()).toBe(child);
    form.setValues({ name: 'Parked' });
    expect(form.getValues()).toEqual({ name: 'Parked' });
    expect(changes).toEqual([]);
    expect(states).toEqual([]);
  } finally {
    root.destroy();
    child.destroy();
    host.remove();
  }
});

import { expect, it } from 'vitest';
import { Region, View } from 'marionette';
import { attachFormKit, FormKitView } from '@mnjs/formkit';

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


it('preserves the legacy redraw notification and retires values at View destruction', async() => {
  const view = new FormKitView({ fields: [{ name: 'notes' }] });
  view.render();
  const events = [];
  view.on('fields:attached', () => events.push('fields'));
  view.setSectionsSchema({ messages: { $el: 'aside' } });
  expect(events).toEqual(['fields']);

  const projection = view.createValueProjection({ read: () => ({ notes: 'never written' }) });
  view.off('before:destroy');
  view.destroy();
  expect(projection.disposed).toBe(true);
  await expect(projection.request()).rejects.toMatchObject({ name: 'AbortError' });
  expect(view.node.children).toHaveLength(0);
});

it('does not expose session cancellation or write overrides to native callers', async() => {
  const owner = new View({ tagName: 'form' });
  const form = attachFormKit(owner);
  const signal = new AbortController().signal;
  let reads = 0;
  const projection = form.createValueProjection({
    read() { reads++; return { notes: 'never written' }; },
  }, { signal, setValues() { throw Error('Private session override was exposed'); } });
  owner.destroy();
  await expect(projection.request()).rejects.toMatchObject({ name: 'AbortError' });
  expect(reads).toBe(0);
});

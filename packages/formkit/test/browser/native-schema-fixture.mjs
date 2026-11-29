export async function showNativeSchemaForm(host, { schema, data, onSubmit }) {
  const [{ Region, View }, { attachFormKit }] = await Promise.all([
    import('marionette'), import('@mnjs/formkit'),
  ]);
  const region = new Region({ el: host });
  const view = new View({
    tagName: 'form',
    template: () => '<div class="fields"></div>',
    regions: { fields: '.fields' },
    events: { submit: event => form.submit(event) },
  });
  const form = attachFormKit(view, { onSubmit });
  region.show(view);
  const fragment = view.showChildView('fields', form.schema(schema, { data }));
  return { form, fragment, destroy: () => region.destroy() };
}

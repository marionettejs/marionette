export async function openPendingSaveFixture(host) {
  const [{ Region, View }, { attachFormKit }, { getNode }] = await Promise.all([
    import('marionette'), import('@mnjs/formkit'), import('@formkit/core'),
  ]);
  const region = new Region({ el: host });
  const pending = Promise.withResolvers();
  const submissions = [];
  const lateFieldError = 'This address was rejected by the sample service.';
  let returned = false;

  function show({ id, onSubmit }) {
    const view = new View({
      tagName: 'form',
      attributes: { id, novalidate: '' },
      template: () => '<div class="email-outlet"></div><button type="submit">Save</button>',
      regions: { email: '.email-outlet' },
      events: { submit: event => form.submit(event) },
    });
    const form = attachFormKit(view, { onSubmit, formProps: { id } });
    view.on('render', () => {
      view.showChildView('email', form.field({
        id: id + '-email', name: 'email', type: 'email', label: 'Email', validation: 'required|email',
      }));
    });
    region.show(view);
    return form;
  }

  const first = show({
    id: 'pending-save-first',
    async onSubmit(values) {
      submissions.push({ owner: 'first', values });
      const errors = await pending.promise;
      first.setErrors([], errors);
      returned = true;
    },
  });

  return {
    submissions,
    get returned() { return returned; },
    lateFieldError,
    replace() {
      show({
        id: 'pending-save-replacement',
        onSubmit(values) { submissions.push({ owner: 'replacement', values }); },
      });
    },
    resolveOldSave: () => pending.resolve({ email: [lateFieldError] }),
    oldNodeIsRegistered: () => Boolean(getNode('pending-save-first')),
    destroy: () => region.destroy(),
  };
}

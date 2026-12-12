# Forms with @mnjs/formkit

Use the optional `@mnjs/formkit` companion for field Views, schema fragments and
validation in a Marionette View. The View owns the form and places its controls
in Regions. One FormKit session manages values and validation for the form.

Check `node_modules/@mnjs/formkit/package.json` in the application.
`@mnjs/formkit` and Marionette are released separately. For a hoisted installation, use the package
directory resolved from the application. The plugin locator reports these paths.

- Start with `node_modules/@mnjs/formkit/guide.md` for a contact preferences form and schema examples.
- Read `node_modules/@mnjs/formkit/readme.md` for the API and how to wait for pending edits.
- Follow the [form workflow and UI checks](../agents.md#build-a-form-with-mnjsformkit) for submission, in-place updates and teardown.

If the installed files are unavailable, use the matching source revision. For `@mnjs/formkit` 0.2.0, see the [FormKit authoring guide](https://github.com/marionettejs/marionette/blob/2e98b7f1f6d69139dc067494e9abc00bf4a472b8/packages/formkit/guide.md#build-a-contact-preferences-form) and [pending-edit guidance](https://github.com/marionettejs/marionette/blob/2e98b7f1f6d69139dc067494e9abc00bf4a472b8/packages/formkit/readme.md#observe-captured-commits-and-wait-for-pending-edits).

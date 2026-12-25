# @mnjs/html: installed-version reference

For template syntax, directives and Marionette integration, first read the version
in `node_modules/@mnjs/html/package.json`, then that installation's
`node_modules/@mnjs/html/guide.md` and `node_modules/@mnjs/html/LIT_DIFFERENCES.md`.
Resolve the package from the application being edited; a hoisted or workspace
installation may not be directly below its working directory. The plugin locator
reports the resolved companion root and existing documentation files without
importing its runtime.

These independently released files take precedence over the HTML snapshot bundled
with core.
Preserve the application's compatible renderer and version; HTML is recommended
for new applications, not required by Router.

If installed documentation is unavailable, use the [bundled HTML guide](../../packages/html/guide.md)
only after checking its version against the application's dependency. Otherwise
consult the source tag matching the installed HTML release rather than silently
substituting current core documentation. The [setup guide](../integrations/setup.md)
covers integration choices; the [routing guide](../guides/routing.md) shows a
routed HTML feature.

## Moving from HTML 1 to HTML 2

HTML 2 keeps synchronous custom directives, `repeat`, `keyed`, `live` and
`unsafeHTML`. It removes `AsyncDirective`, `until`, `ref` and element slots. The
`@mnjs/html/async-directive` and `@mnjs/html/directive-helpers` entry points
are gone. Use View `ui` bindings for element references.
Keep subscriptions and cleanup in the View. The HTML 2 adapter supplies
`setContents` and `detachContents` without directive connection callbacks.

The quick start pins `@mnjs/html@2.0.0`. Its [migration guide](https://github.com/marionettejs/marionette/blob/9a10a4b63a52ffe3d5e26fa3716013384e7af4b8/packages/html/MIGRATION.md)
is also available at `node_modules/@mnjs/html/MIGRATION.md`. For async directives, use the
[separate adapter and its matching templates](../../packages/html/guide.md#choosing-a-dom-integration)
on a fresh runtime.

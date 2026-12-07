# Marionette in Storybook

A private, standalone Storybook project using the stock HTML/Vite renderer
and published Marionette. This example does not change Marionette's runtime,
its release, or the root install.

```sh
cd examples/storybook
npm ci
npm run dev
```

Open Storybook's **Draft Editor → Blank**. Type in the draft, then change
`title` in Controls. The heading changes without replacing the textarea.
Click **Save draft** to see the Marionette event in Actions. The Docs page
renders separate Views with independent drafts, including two instances of the
same story. **Broadcast refresh** intentionally reaches all mounted editors.

`marionette-story.js` is the adapter. A small custom-element host takes care
of the HTML renderer's insertion/removal boundary. Each canvas gets its own
Region; the Region shows the View once attached and destroys it when removed.
Story authors explicitly choose which args update the existing View. This
example uses a View method for the title rather than rerendering the template;
it keeps the input and draft intact. Initial data is a fixture, not a live
Control. No global Marionette renderer or data configuration is required.

To verify the static Storybook build in Chromium:

```sh
npx playwright install chromium
npm test
```

To use a Chromium binary you already have, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium` when running `npm test`.
The static build, report, and test results stay under `dist/`.

The tests drive the built manager and preview. They cover Controls, story
navigation, Radio cleanup, Docs draft isolation, and recovery after mount
failures.

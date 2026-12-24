# Work on Small victories

- Use `npm install` for setup. Follow `node_modules/marionette/docs/agents.md`
  and `node_modules/marionette/docs/guides/composition.md`.
- For the installed skill read `node_modules/marionette/skills/marionette/SKILL.md`.
- `src/main.js` configures HTML and data, owns the wins and mounts the board.
  `src/board.js` owns the form and borrows the wins. Replace only the latest
  win through its Region. Bind events on the View and put values in
  `@mnjs/html` templates.
- Update `test/board.test.js` for behavior changes. Run `npm run check` and
  try the keyboard flow in `npm run dev`.

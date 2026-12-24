# Small victories

Use Node 22.22.2+ on 22.x, 24.15.0+ on 24.x, or 26.x with npm.

```sh
npm install
npm run check
npm run dev
```

Commit the lockfile after the first install. Use `npm ci` on subsequent checkouts.

Open the URL Vite prints. Count two wins, one by clicking and one with Enter.
Only the latest stays on screen. Reload to start over.

`npm run check` lints, type-checks the JavaScript in `src/`, tests the entry
point in JSDOM and builds for production. See [AGENTS.md](AGENTS.md) for the
installed guides.

**First edit** — Add a “Reset count” button. Clear the latest win and restart
numbering at one. Keep the unfinished input and focus it. Extend
`test/board.test.js` first.

# Release @mnjs/formkit

FormKit has its own version and lockfile. It is not part of the coordinated
Marionette release. Merging a FormKit change runs checks but does not publish it.

1. Check that the **FormKit package** workflow passed on the exact commit to
   release. Both the package and browser jobs must pass. The package job checks
   fresh installs from a tarball using the supported Node versions. The browser
   job exercises a packed tarball on Chromium, Firefox and WebKit.
2. Download `formkit-public-browser-<commit SHA>` from that successful run.
   Extract `mnjs-formkit-<version>.tgz` and `pack.json`. Verify the tarball's
   SHA-512 integrity matches `pack.json`, and confirm the name and version match
   `packages/formkit/package.json` at that commit. Use this archive rather than
   repacking a working directory.
3. Check that the intended npm version does not already exist. After explicit
   release approval, use an authorized `@mnjs` publisher and run
   `npm publish ./mnjs-formkit-<version>.tgz --access public` against the public
   npm registry. A successful GitHub check is not proof of publish access.
4. Verify `npm view @mnjs/formkit@<version> version dist.integrity` returns the
   intended version and exact published artifact integrity. Confirm the intended
   dist-tag and a fresh registry install before announcing the release.

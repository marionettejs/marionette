# Release @mnjs/formkit

FormKit has its own version and lockfile. It is not part of the coordinated
Marionette release. Merging a FormKit change runs checks but does not publish it.

1. Check that the **FormKit package** workflow passed on the exact commit to
   release. Both the package and browser jobs must pass. The package job checks
   fresh installs from a tarball using the supported Node versions. The browser
   job exercises a packed tarball on Chromium, Firefox and WebKit.
2. Download both artifacts from that successful run: `formkit-public-browser-<commit SHA>`
   for `mnjs-formkit-<version>.tgz` and `pack.json`, and `formkit-validation-<commit SHA>`
   for the `clean-consumer-*.json` reports. Verify the tarball's SHA-512 integrity
   matches `pack.json` and the `integrity` in the successful clean-consumer reports.
   If these differ, verify a
   clean install of the browser-tested archive before publishing it. Confirm the name and version match
   `packages/formkit/package.json` at that commit. Use this archive rather than
   repacking a working directory.
3. Check that `npm view @mnjs/formkit@<version> version --registry=https://registry.npmjs.org/`
   reports the version as absent. After explicit
   release approval, use an authorized `@mnjs` publisher and run
   `npm publish ./mnjs-formkit-<version>.tgz --access public --registry=https://registry.npmjs.org/`.
   A successful GitHub check is not proof of publish access.
4. Run `npm view @mnjs/formkit@<version> version dist.integrity --registry=https://registry.npmjs.org/`.
   Confirm the version and compare `dist.integrity` with `pack.json` from step 2. Confirm the intended
   dist-tag and a fresh registry install before announcing the release.

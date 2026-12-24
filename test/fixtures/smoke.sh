#!/usr/bin/env bash
# Reuse an explicit candidate in CI; local callers may pack already built outputs.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ "$#" -gt 0 ]; then
  arguments=("$@")
else
artifacts=$(mktemp -d "${TMPDIR:-/tmp}/marionette-package-smoke.XXXXXX")
trap 'rm -rf "$artifacts"' EXIT

directories=(.package packages/data packages/adapters packages/utils packages/radio)
flags=(--tarball --data-tarball --adapters-tarball --utils-tarball --radio-tarball)
arguments=()
for index in "${!directories[@]}"; do
  filename=$(cd "${directories[$index]}" && npm pack --ignore-scripts --silent --pack-destination "$artifacts")
  arguments+=("${flags[$index]}" "$artifacts/$filename")
done
fi

# CJS runtime, standalone ESM/CJS, types, bundling/maps, adapters, Backbone lists, the quick start and packaged skills.
# Full fixture coverage remains on master pushes and release certification.
status=0
for fixture in cjs-node standalone-packages core-types vite cjs-adapters collection-removal-survivors docs-quick-start docs-package; do
  if ! npm run test:fixtures -- "${arguments[@]}" --fixture "$fixture" \
    --report "test/tmp/fixture-reports/smoke-$fixture.json"; then
    status=1
  fi
done
exit "$status"

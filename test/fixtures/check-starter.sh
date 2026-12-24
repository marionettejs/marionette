#!/usr/bin/env bash
set -euo pipefail

# Test committed files outside the checkout and its node_modules.
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
git -c core.autocrlf=false archive HEAD:examples/starter | tar -x -C "$work"
(
  cd "$work"
  npm ci
  npm run check
)

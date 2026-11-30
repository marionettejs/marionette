#!/usr/bin/env bash
# Draft: run only in a separately authorized npm-enabled runner. No repository writes.
set -euo pipefail
umask 077
trap 'printf "Lock recovery failed at step line %s\n" "$LINENO" >&2' ERR
test "$#" = 3
before="$1" candidate="$2" output="$3"
[[ -f "$before" && ! -L "$before" ]]
[[ -f "$candidate" && ! -L "$candidate" ]]
[[ ! -e "$output" && ! -L "$output" ]]
test "$(node --version)" = v24.19.0
test "$(npm --version)" = 11.17.0
test "$(sha256sum < "$before" | cut -d' ' -f1)" = e3b1ca4f964eebb3ed95bfdb5d3e679155b38d36b62ea3f6a55dfcdce384af64
test "$(sha256sum < "$candidate" | cut -d' ' -f1)" = dd79ff28af24b1b7ce06e8e666686e0b31ca269774a9b1aa32beb5d572916dc9
support="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d "$RUNNER_TEMP/formkit-210-recover.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
mkdir "$work"/{a,b,meta,home}
touch "$work/user.npmrc" "$work/global.npmrc"
registry=https://registry.npmjs.org/
clean_npm() {
  env -i PATH="$PATH" HOME="$work/home" LANG=C.UTF-8 CI=1 \
    NPM_CONFIG_USERCONFIG="$work/user.npmrc" NPM_CONFIG_GLOBALCONFIG="$work/global.npmrc" NPM_CONFIG_CACHE="$work/cache" \
    npm "$@" --registry="$registry" --loglevel=error --logs-max=0
}
echo "Inputs and toolchain verified"
for name in core dev i18n inputs observer react rules themes utils validation vue; do
  clean_npm view "@formkit/$name@2.10.0" dist --json > "$work/meta/$name.json" || { echo "Registry metadata failed: $name" >&2; exit 1; }
done
echo "Registry metadata resolved"
for dir in "$work"/{a,b}; do
  cp "$before" "$dir/package-lock.json"
  cp "$candidate" "$dir/package.json"
  (cd "$dir"; clean_npm install --package-lock-only --ignore-scripts --no-audit --no-fund --workspaces=false) >/dev/null || { echo "Isolated npm lock generation failed" >&2; exit 1; }
  test ! -e "$dir/node_modules"
done
cmp -s "$work/a/package-lock.json" "$work/b/package-lock.json"
node "$support/verify-lock.mjs" "$before" "$work/a/package-lock.json" "$candidate" "$work/meta" > "$work/public-receipt.json"
mkdir -- "$output"
cp "$work/a/package-lock.json" "$output/package-lock.json"
cp "$work/public-receipt.json" "$output/public-formkit-210-lock-receipt.json"

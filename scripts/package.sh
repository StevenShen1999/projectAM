#!/bin/sh
# Build the two zips to upload: one for the Chrome Web Store, one for
# addons.mozilla.org. Each holds only what the extension needs at run time:
# no tests, no node_modules.
# Run from anywhere: npm run package
set -eu

cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
chrome="dist/region-check-for-apple-music-$version-chrome.zip"
firefox="dist/region-check-for-apple-music-$version-firefox.zip"

mkdir -p dist
rm -f "$chrome" "$firefox"

zip -q -r -X "$chrome" manifest.json icons src -x '*.DS_Store'

# The Firefox zip is dist/firefox/ with the manifest at its root.
node scripts/build-firefox.mjs >/dev/null
(cd dist/firefox && zip -q -r -X "../../$firefox" manifest.json icons src)

for out in "$chrome" "$firefox"; do
  echo "$out"
  unzip -l "$out"
done

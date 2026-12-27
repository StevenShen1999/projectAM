#!/bin/sh
# Build the zip to upload to the Chrome Web Store.
# It holds only what the extension needs at run time: no tests, no node_modules.
# Run from anywhere: npm run package
set -eu

cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
out="dist/region-check-for-apple-music-$version.zip"

mkdir -p dist
rm -f "$out"
zip -q -r -X "$out" manifest.json icons src -x '*.DS_Store'
echo "$out"
unzip -l "$out"

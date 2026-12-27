// Builds the Firefox copy of the extension in dist/firefox/.
//
// manifest.json stays the Chrome manifest. Firefox needs three things it does
// not have, so this script derives a Firefox manifest from it:
//   - background.scripts, because Firefox has no extension service workers
//   - an add-on id, which Mozilla needs to sign a Manifest V3 add-on
//   - a data collection declaration, required of new add-ons
// The code in src/ is copied unchanged.
//
// Run from anywhere: npm run build:firefox
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Permanent once the add-on is submitted to addons.mozilla.org. */
export const FIREFOX_ADDON_ID = 'region-check-for-apple-music@stevenshen1999.github.io';

/** First Firefox version that reads data_collection_permissions. */
export const FIREFOX_MIN_VERSION = '140.0';

export function firefoxManifest(chromeManifest) {
  const { minimum_chrome_version: _chromeOnly, background, ...shared } = chromeManifest;
  return {
    ...shared,
    background: { scripts: [background.service_worker], type: background.type },
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_ADDON_ID,
        strict_min_version: FIREFOX_MIN_VERSION,
        data_collection_permissions: { required: ['none'] },
      },
    },
  };
}

const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function buildFirefox(outDir = join(projectDir, 'dist/firefox')) {
  const chromeManifest = JSON.parse(readFileSync(join(projectDir, 'manifest.json'), 'utf8'));
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const dir of ['icons', 'src']) {
    cpSync(join(projectDir, dir), join(outDir, dir), {
      recursive: true,
      filter: (path) => !path.endsWith('.DS_Store'),
    });
  }
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(firefoxManifest(chromeManifest), null, 2)}\n`);
  return outDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(buildFirefox());
}

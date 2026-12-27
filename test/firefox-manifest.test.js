import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { FIREFOX_ADDON_ID, firefoxManifest } from '../scripts/build-firefox.mjs';

const chrome = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const firefox = firefoxManifest(chrome);

test('the Firefox manifest runs the background code as a script, not a service worker', () => {
  assert.deepEqual(firefox.background, { scripts: ['src/background.js'], type: 'module' });
});

test('the Firefox manifest carries the add-on id and declares no data collection', () => {
  const { gecko } = firefox.browser_specific_settings;
  assert.equal(gecko.id, FIREFOX_ADDON_ID);
  assert.deepEqual(gecko.data_collection_permissions, { required: ['none'] });
  assert.equal(gecko.strict_min_version, '140.0');
});

test('the Firefox manifest drops Chrome-only keys and keeps everything else', () => {
  assert.equal('minimum_chrome_version' in firefox, false);
  for (const key of ['manifest_version', 'name', 'version', 'description', 'permissions', 'host_permissions', 'action', 'icons', 'content_scripts']) {
    assert.deepEqual(firefox[key], chrome[key], key);
  }
});

test('the Chrome manifest is left untouched', () => {
  assert.equal(chrome.background.service_worker, 'src/background.js');
  assert.equal('browser_specific_settings' in chrome, false);
});

// End-to-end check: loads the unpacked extension into Chromium and visits real
// Apple Music pages. Not part of `npm test`; needs network access.
// See test/support/browser.mjs for which Chromium is used.
import assert from 'node:assert/strict';
import { join } from 'node:path';

import { launchWithExtension, waitFor, waitForMarks as expectMarks } from './support/browser.mjs';

const screenshotDir = process.env.E2E_SCREENSHOT_DIR;
const { context, worker, extensionId, close } = await launchWithExtension();

try {
  const badgeOf = (page) =>
    worker.evaluate(async (url) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      return tab ? chrome.action.getBadgeText({ tabId: tab.id }) : null;
    }, page.url());
  const expectBadge = (page, text) =>
    waitFor(`badge ${text} on ${page.url()}`, () => badgeOf(page), (v) => v === text);

  const page = await context.newPage();

  // 1. The two songs from the original report.
  await page.goto('https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  await expectBadge(page, '✓');
  console.log('ok  song available in RU shows ✓');

  await page.goto('https://music.apple.com/au/album/any-love-of-any-kind-feat-bryce-dessner/1818147007?i=1818147010');
  await expectBadge(page, '✕');
  console.log('ok  song missing in RU shows ✕');

  // 2. Album pages: toolbar badge plus a mark on every track row.
  await page.goto('https://music.apple.com/au/album/a-head-full-of-dreams/1053933969');
  await expectBadge(page, '✓');
  const available = await expectMarks(page, 'available');
  console.log(`ok  available album: badge ✓ and ${available.rows} tracks marked ✓`);
  if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'album-available.png') });

  await page.goto('https://music.apple.com/au/album/woodkid-for-death-stranding-2-on-the-beach/1818147007');
  await expectBadge(page, '✕');
  const missing = await expectMarks(page, 'unavailable');
  console.log(`ok  missing album: badge ✕ and ${missing.rows} tracks marked ✕`);
  if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'album-missing.png') });

  // 3. A page that is not a song or album gets no badge.
  await page.goto('https://music.apple.com/au/artist/coldplay/471744');
  await expectBadge(page, '');
  console.log('ok  artist page has no badge');

  // 4. Popup: paste a link, then change the region.
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 320, height: 420 });
  await popup.goto(`chrome-extension://${extensionId}/src/popup.html`);
  await popup.fill('#link', 'https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  await popup.waitForSelector('#pasted .badge.available');
  assert.match(await popup.textContent('#pasted'), /Song is available in Russia/);
  assert.match(await popup.textContent('#pasted button'), /Copy RU link/);
  console.log('ok  popup: pasted link reports available in Russia');
  if (screenshotDir) await popup.screenshot({ path: join(screenshotDir, 'popup.png') });

  await popup.fill('#link', 'https://music.apple.com/au/album/x/1818147007?i=1818147010');
  await popup.waitForSelector('#pasted .badge.unavailable');
  console.log('ok  popup: pasted link reports not available in Russia');

  await page.goto('https://music.apple.com/au/album/woodkid-for-death-stranding-2-on-the-beach/1818147007');
  await expectMarks(page, 'unavailable');
  await popup.fill('#region', 'au');
  await expectBadge(page, '✓');
  await expectMarks(page, 'available');
  console.log('ok  changing the region to AU flips the badge and the track marks');
} finally {
  await close();
}
console.log('e2e passed');

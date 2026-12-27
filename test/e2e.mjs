// End-to-end check: loads the unpacked extension into Chromium and visits real
// Apple Music pages. Not part of `npm test`; needs network access.
//
// Uses the Chromium that Playwright has cached, or CHROMIUM_PATH if set.
// Branded Google Chrome cannot be used: it ignores --load-extension.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const extensionDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const screenshotDir = process.env.E2E_SCREENSHOT_DIR;

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  if (existsSync(chromium.executablePath())) return chromium.executablePath();
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const builds = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
  for (const build of builds) {
    for (const arch of ['chrome-mac-arm64', 'chrome-mac']) {
      for (const app of ['Google Chrome for Testing', 'Chromium']) {
        const path = join(cache, build, arch, `${app}.app/Contents/MacOS/${app}`);
        if (existsSync(path)) return path;
      }
    }
  }
  throw new Error('No Chromium found. Set CHROMIUM_PATH.');
}

async function waitFor(what, read, accept, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await read();
    if (accept(last)) return last;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${what}; last value: ${JSON.stringify(last)}`);
}

const profile = mkdtempSync(join(tmpdir(), 'amrc-e2e-'));
const context = await chromium.launchPersistentContext(profile, {
  executablePath: findChromium(),
  headless: false,
  args: ['--headless=new', `--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  viewport: { width: 1200, height: 900 },
});

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(worker.url()).host;

  const badgeOf = (page) =>
    worker.evaluate(async (url) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
      return tab ? chrome.action.getBadgeText({ tabId: tab.id }) : null;
    }, page.url());
  const expectBadge = (page, text) =>
    waitFor(`badge ${text} on ${page.url()}`, () => badgeOf(page), (v) => v === text);

  const marksOf = (page) =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-testid="track-list-item"]')];
      const marks = rows.map((r) => r.querySelector('.amrc-mark')?.dataset.status ?? null);
      return { rows: rows.length, marks };
    });
  const expectMarks = (page, status) =>
    waitFor(
      `every track marked ${status} on ${page.url()}`,
      () => marksOf(page),
      (v) => v.rows > 0 && v.marks.every((m) => m === status),
    );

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
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log('e2e passed');

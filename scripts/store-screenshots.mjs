// Takes the 1280x800 screenshots for the Chrome Web Store listing.
// Needs network access. Run: npm run store:screenshots
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { launchWithExtension, projectDir, waitForMarks } from '../test/support/browser.mjs';

const outDir = join(projectDir, 'store/screenshots');
const viewport = { width: 1280, height: 800 };
const { context, extensionId, close } = await launchWithExtension({ viewport });

try {
  const page = await context.newPage();

  await page.goto('https://music.apple.com/au/album/a-head-full-of-dreams/1053933969');
  await waitForMarks(page, 'available');
  await page.screenshot({ path: join(outDir, '1-album-available.png') });

  await page.goto('https://music.apple.com/au/album/woodkid-for-death-stranding-2-on-the-beach/1818147007');
  await waitForMarks(page, 'unavailable');
  await page.screenshot({ path: join(outDir, '2-album-not-available.png') });

  // The popup cannot be captured over a page in headless Chromium, so it is
  // shown on its own, enlarged, on a plain background.
  const popup = await context.newPage();
  await popup.setViewportSize(viewport);
  await popup.goto(`chrome-extension://${extensionId}/src/popup.html`);
  await popup.fill('#link', 'https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  await popup.waitForSelector('#pasted .badge.available');
  await popup.addStyleTag({
    content: `
      html { height: 100%; display: grid; place-items: center; background: #e8eaed; }
      body { zoom: 2; border-radius: 10px; box-shadow: 0 6px 30px rgba(0, 0, 0, 0.22); }
    `,
  });
  await popup.locator('#link').blur();
  await popup.screenshot({ path: join(outDir, '3-popup.png') });

  // Small promotional tile, 440x280.
  const icon = readFileSync(join(projectDir, 'icons/icon128.png')).toString('base64');
  const tile = await context.newPage();
  await tile.setViewportSize({ width: 440, height: 280 });
  await tile.setContent(`
    <body style="margin:0;height:100vh;display:grid;place-items:center;background:#1f2430;
                 font:600 22px -apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;color:#fff">
      <div style="text-align:center">
        <img src="data:image/png;base64,${icon}" width="128" height="128" alt="">
        <div>Region Check</div>
        <div style="font-weight:400;font-size:15px;color:#b6bcc8;margin-top:4px">for Apple Music</div>
      </div>
    </body>`);
  await tile.screenshot({ path: join(projectDir, 'store/promo-small-440x280.png') });
} finally {
  await close();
}
console.log('images written to store/');

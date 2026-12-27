// Starts Chromium with the unpacked extension loaded.
//
// Uses the Chromium that Playwright has cached, or CHROMIUM_PATH if set.
// Branded Google Chrome cannot be used: it ignores --load-extension.
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

export const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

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

/**
 * Returns { context, worker, extensionId, close }.
 * EXTENSION_DIR overrides the folder to load, e.g. an unzipped store package.
 */
export async function launchWithExtension({ viewport = { width: 1200, height: 900 } } = {}) {
  const extensionDir = resolve(process.env.EXTENSION_DIR ?? projectDir);
  const profile = mkdtempSync(join(tmpdir(), 'amrc-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: findChromium(),
    headless: false,
    args: ['--headless=new', `--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    viewport,
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return {
    context,
    worker,
    extensionId: new URL(worker.url()).host,
    async close() {
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

export async function waitFor(what, read, accept, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await read();
    if (accept(last)) return last;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${what}; last value: ${JSON.stringify(last)}`);
}

/** Wait until every track row on the page carries a mark with this status. */
export function waitForMarks(page, status) {
  return waitFor(
    `every track marked ${status} on ${page.url()}`,
    () =>
      page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-testid="track-list-item"]')];
        return { rows: rows.length, marks: rows.map((r) => r.querySelector('.amrc-mark')?.dataset.status ?? null) };
      }),
    (v) => v.rows > 0 && v.marks.every((m) => m === status),
  );
}

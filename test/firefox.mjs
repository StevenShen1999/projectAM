// End-to-end check in Firefox: builds dist/firefox/, loads it into the
// installed Firefox (headless, throwaway profile) and visits real Apple Music
// pages. Not part of `npm test`; needs network access and Firefox 140 or later.
//
// Firefox is driven over WebDriver BiDi, which needs no extra dependency.
// Set FIREFOX_PATH to use another Firefox binary.
//
// Two installs, because automation may not open an extension page directly:
//   1. The build exactly as packaged: track marks on album pages.
//   2. A temporary copy that also marks src/ as web accessible, so a tab can
//      navigate to the popup page: toolbar badge, popup, region change.
// The second run also sets MOZ_REMOTE_ALLOW_SYSTEM_ACCESS, which Firefox
// requires before automation may run script inside an extension page.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildFirefox, FIREFOX_ADDON_ID } from '../scripts/build-firefox.mjs';

const FIREFOX = process.env.FIREFOX_PATH ?? '/Applications/Firefox.app/Contents/MacOS/firefox';
// Fixes the moz-extension:// host, which Firefox otherwise picks at random.
const EXTENSION_UUID = '0f8b2c1e-7d3a-4b6e-9c55-2a1d4e6f7a90';
const AVAILABLE_ALBUM = 'https://music.apple.com/au/album/a-head-full-of-dreams/1053933969';
const MISSING_ALBUM = 'https://music.apple.com/au/album/woodkid-for-death-stranding-2-on-the-beach/1818147007';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((ok, no) => {
    const server = createServer();
    server.once('error', no);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });
}

async function waitFor(what, read, accept, timeoutMs = 40_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await read();
      if (accept(last)) return last;
    } catch (err) {
      last = String(err.message);
    }
    await sleep(400);
  }
  throw new Error(`Timed out waiting for ${what}; last value: ${JSON.stringify(last)}`);
}

/** Starts Firefox and returns { send, evalIn, close }. */
async function startFirefox() {
  if (!existsSync(FIREFOX)) throw new Error(`No Firefox at ${FIREFOX}. Set FIREFOX_PATH.`);
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), 'amrc-ff-'));
  const uuids = JSON.stringify({ [FIREFOX_ADDON_ID]: EXTENSION_UUID });
  writeFileSync(join(profile, 'user.js'), `user_pref("extensions.webextensions.uuids", ${JSON.stringify(uuids)});\n`);
  const firefox = spawn(
    FIREFOX,
    ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(port)],
    { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } },
  );

  let ws;
  const close = async () => {
    try {
      ws?.close();
    } catch {}
    firefox.kill();
    await sleep(1500);
    rmSync(profile, { recursive: true, force: true });
  };

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        ws = new WebSocket(`ws://127.0.0.1:${port}/session`);
        await new Promise((ok, no) => {
          ws.onopen = ok;
          ws.onerror = no;
        });
        break;
      } catch (err) {
        if (attempt === 60) throw new Error('Firefox did not open its automation port');
        await sleep(500);
      }
    }

    let nextId = 0;
    const pending = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.type === 'error') waiter.no(new Error(`${message.error}: ${message.message}`));
      else waiter.ok(message.result);
    };
    const send = (method, params = {}) =>
      new Promise((ok, no) => {
        const id = ++nextId;
        pending.set(id, { ok, no });
        ws.send(JSON.stringify({ id, method, params }));
      });
    /** Runs the body of an async function in a tab and returns its JSON-able result. */
    const evalIn = async (context, body) => {
      const reply = await send('script.evaluate', {
        expression: `(async () => { ${body} })().then((v) => JSON.stringify(v))`,
        target: { context },
        awaitPromise: true,
      });
      if (reply.type === 'exception') throw new Error(reply.exceptionDetails.text);
      return reply.result.value === undefined ? undefined : JSON.parse(reply.result.value);
    };

    await send('session.new', { capabilities: {} });
    return { send, evalIn, close };
  } catch (err) {
    await close();
    throw err;
  }
}

const READ_MARKS = `
  const rows = [...document.querySelectorAll('[data-testid="track-list-item"]')];
  return { rows: rows.length, marks: rows.map((r) => r.querySelector('.amrc-mark')?.dataset.status ?? null) };`;

function expectMarks(evalIn, tab, status) {
  return waitFor(
    `every track marked ${status}`,
    () => evalIn(tab, READ_MARKS),
    (v) => v.rows > 0 && v.marks.every((m) => m === status),
  );
}

const buildDir = buildFirefox();
const testDir = mkdtempSync(join(tmpdir(), 'amrc-ff-build-'));
let firefox;

try {
  firefox = await startFirefox();
  const { send, evalIn } = firefox;
  const goto = (context, url) => send('browsingContext.navigate', { context, url, wait: 'complete' });
  const version = await evalIn((await send('browsingContext.create', { type: 'tab' })).context, 'return navigator.userAgent;');
  console.log(`    ${version}`);

  // 1. The build exactly as packaged.
  const { extension } = await send('webExtension.install', { extensionData: { type: 'path', path: buildDir } });
  assert.equal(extension, FIREFOX_ADDON_ID);
  const { context: page } = await send('browsingContext.create', { type: 'tab' });

  await goto(page, AVAILABLE_ALBUM);
  const available = await expectMarks(evalIn, page, 'available');
  console.log(`ok  packaged build, available album: ${available.rows} tracks marked ✓`);

  await goto(page, MISSING_ALBUM);
  const missing = await expectMarks(evalIn, page, 'unavailable');
  console.log(`ok  packaged build, missing album: ${missing.rows} tracks marked ✕`);

  // 2. The same build plus web_accessible_resources, to reach the popup page.
  // Installed over the first one, which keeps the extension's moz-extension:// host.
  cpSync(buildDir, testDir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(testDir, 'manifest.json'), 'utf8'));
  manifest.web_accessible_resources = [{ resources: ['src/*'], matches: ['https://music.apple.com/*'] }];
  writeFileSync(join(testDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await send('webExtension.install', { extensionData: { type: 'path', path: testDir } });

  const { context: popup } = await send('browsingContext.create', { type: 'tab' });
  await goto(popup, 'https://music.apple.com/au/new');
  await send('script.evaluate', {
    expression: `location.assign('moz-extension://${EXTENSION_UUID}/src/popup.html')`,
    target: { context: popup },
    awaitPromise: false,
  });
  await waitFor('the popup page', () => evalIn(popup, 'return location.href;'), (v) => String(v).startsWith('moz-extension://'));

  const badgeOf = (urlPart) =>
    evalIn(
      popup,
      `const tab = (await browser.tabs.query({})).find((t) => (t.url || '').includes(${JSON.stringify(urlPart)}));
       return tab ? await browser.action.getBadgeText({ tabId: tab.id }) : null;`,
    );
  const expectBadge = (urlPart, text) => waitFor(`badge ${text}`, () => badgeOf(urlPart), (v) => v === text);
  const fill = (id, value) =>
    evalIn(
      popup,
      `const input = document.getElementById(${JSON.stringify(id)});
       input.value = ${JSON.stringify(value)};
       input.dispatchEvent(new Event('input', { bubbles: true }));
       input.dispatchEvent(new Event('change', { bubbles: true }));`,
    );
  const pasted = () => evalIn(popup, `return document.getElementById('pasted').textContent;`);

  await goto(page, MISSING_ALBUM);
  await expectBadge('1818147007', '✕');
  console.log('ok  missing album shows ✕ on the toolbar');

  await goto(page, 'https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  await expectBadge('1053934858', '✓');
  console.log('ok  song available in RU shows ✓ on the toolbar');

  await fill('link', 'https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  const yes = await waitFor('popup verdict', pasted, (v) => /Song is available in Russia/.test(v));
  assert.match(yes, /Catalogue lookup: .*Page: page loads/);
  assert.match(yes, /Copy RU link/);
  console.log('ok  popup: pasted link reports available in Russia, both checks answering');

  // A real click, because Firefox only lets a page write to the clipboard on a user gesture.
  const at = await evalIn(
    popup,
    `const r = document.querySelector('#pasted button').getBoundingClientRect();
     return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };`,
  );
  await send('input.performActions', {
    context: popup,
    actions: [
      {
        type: 'pointer',
        id: 'mouse',
        actions: [
          { type: 'pointerMove', x: at.x, y: at.y },
          { type: 'pointerDown', button: 0 },
          { type: 'pointerUp', button: 0 },
        ],
      },
    ],
  });
  await waitFor('the copy button to confirm', pasted, (v) => /Copied/.test(v), 10_000);
  console.log('ok  popup: Copy RU link reports Copied');

  await fill('link', 'https://music.apple.com/au/album/x/1818147007?i=1818147010');
  const no = await waitFor('popup verdict', pasted, (v) => /Song is not available in Russia/.test(v));
  assert.match(no, /Page: page not found/);
  console.log('ok  popup: pasted link reports not available in Russia');

  await goto(page, MISSING_ALBUM);
  await expectMarks(evalIn, page, 'unavailable');
  await fill('region', 'au');
  await expectBadge('1818147007', '✓');
  await expectMarks(evalIn, page, 'available');
  console.log('ok  changing the region to AU flips the badge and the track marks');
} finally {
  await firefox?.close();
  rmSync(testDir, { recursive: true, force: true });
}
console.log('firefox e2e passed');

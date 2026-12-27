// Service worker: runs the checks, caches results, and paints the toolbar badge.

import {
  DEFAULT_REGION,
  isValidRegion,
  parseAppleMusicUrl,
  songIdFromHref,
  withStorefront,
} from './lib/apple-music.js';
import { Status, checkItem, lookupStatuses } from './lib/availability.js';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_TITLE = 'Region Check for Apple Music';

const BADGES = {
  [Status.AVAILABLE]: { text: '✓', color: '#1a7f37' },
  [Status.UNAVAILABLE]: { text: '✕', color: '#cf222e' },
  [Status.UNKNOWN]: { text: '?', color: '#9a6700' },
  checking: { text: '…', color: '#6e7781' },
};

// ---------------------------------------------------------------- settings

async function getRegion() {
  const { region } = await chrome.storage.sync.get({ region: DEFAULT_REGION });
  return isValidRegion(region) ? region : DEFAULT_REGION;
}

// ------------------------------------------------------------------- cache
// Kept in memory and mirrored to session storage, because the service worker
// is stopped when idle. Only firm answers are cached.

const memory = new Map();
const inFlight = new Map();

async function cacheGetMany(keys) {
  const out = new Map();
  const missing = keys.filter((k) => !memory.has(k));
  if (missing.length) {
    const stored = await chrome.storage.session.get(missing);
    for (const [k, entry] of Object.entries(stored)) memory.set(k, entry);
  }
  const now = Date.now();
  for (const k of keys) {
    const entry = memory.get(k);
    if (entry && now - entry.at < CACHE_TTL_MS) out.set(k, entry.value);
  }
  return out;
}

async function cacheSetMany(entries) {
  if (!entries.size) return;
  const at = Date.now();
  const toStore = {};
  for (const [k, value] of entries) {
    const entry = { at, value };
    memory.set(k, entry);
    toStore[k] = entry;
  }
  await chrome.storage.session.set(toStore);
}

async function cacheClear() {
  memory.clear();
  await chrome.storage.session.clear();
}

// ------------------------------------------------------------------ checks

/** Full check (lookup API and page status) of the song or album a link points at. */
async function checkUrl(url) {
  const region = await getRegion();
  const parsed = parseAppleMusicUrl(url);
  if (!parsed?.item) return { supported: false, region };

  const { item } = parsed;
  const key = `full|${region}|${item.kind}|${item.id}`;
  const base = {
    supported: true,
    region,
    item,
    sourceStorefront: parsed.storefront,
    shareUrl: withStorefront(url, region),
  };

  const cached = (await cacheGetMany([key])).get(key);
  if (cached) return { ...base, ...cached };

  if (!inFlight.has(key)) {
    inFlight.set(
      key,
      checkItem(item, region)
        .then(async (result) => {
          if (result.status !== Status.UNKNOWN) await cacheSetMany(new Map([[key, result]]));
          return result;
        })
        .finally(() => inFlight.delete(key)),
    );
  }
  return { ...base, ...(await inFlight.get(key)) };
}

/** Lookup-only check of many track links at once, for the marks in track lists. */
async function checkSongLinks(hrefs) {
  const region = await getRegion();
  const idByHref = new Map();
  for (const href of hrefs) {
    const id = songIdFromHref(href);
    if (id) idByHref.set(href, id);
  }

  const ids = [...new Set(idByHref.values())];
  const keyOf = (id) => `lookup|${region}|${id}`;
  const cached = await cacheGetMany(ids.map(keyOf));
  const statusById = new Map();
  for (const id of ids) {
    const hit = cached.get(keyOf(id));
    if (hit) statusById.set(id, hit);
  }

  const missing = ids.filter((id) => !statusById.has(id));
  if (missing.length) {
    const looked = await lookupStatuses(missing, region);
    const toCache = new Map();
    for (const [id, { status }] of looked) {
      statusById.set(id, status);
      if (status !== Status.UNKNOWN) toCache.set(keyOf(id), status);
    }
    await cacheSetMany(toCache);
  }

  const statuses = {};
  for (const [href, id] of idByHref) statuses[href] = statusById.get(id) ?? Status.UNKNOWN;
  return { region, statuses };
}

// ------------------------------------------------------------------- badge

function regionName(region) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(region.toUpperCase());
  } catch {
    return region.toUpperCase();
  }
}

function titleFor(result) {
  const where = regionName(result.region);
  const what = result.item.kind === 'album' ? 'Album' : 'Song';
  if (result.status === Status.AVAILABLE) return `${what} is available in ${where}`;
  if (result.status === Status.UNAVAILABLE) return `${what} is not available in ${where}`;
  return `Could not tell whether this ${what.toLowerCase()} is available in ${where}`;
}

async function paint(tabId, badge, title) {
  // The tab may have closed while a check was running.
  try {
    await chrome.action.setBadgeText({ tabId, text: badge?.text ?? '' });
    if (badge) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: badge.color });
      await chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' });
    }
    await chrome.action.setTitle({ tabId, title });
  } catch {
    /* tab is gone */
  }
}

async function refreshTab(tabId, url) {
  if (!parseAppleMusicUrl(url)?.item) {
    await paint(tabId, null, DEFAULT_TITLE);
    return;
  }
  await paint(tabId, BADGES.checking, 'Checking…');
  const result = await checkUrl(url);

  // Apple Music is a single-page app: the tab may have moved on meanwhile.
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || tab.url !== url) return;
  await paint(tabId, BADGES[result.status], titleFor(result));
}

async function refreshAllTabs() {
  const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' });
  await Promise.all(tabs.map((tab) => tab.url && refreshTab(tab.id, tab.url)));
}

// ------------------------------------------------------------------ events

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) refreshTab(tabId, changeInfo.url);
  else if (changeInfo.status === 'complete' && tab.url) refreshTab(tabId, tab.url);
});

chrome.runtime.onInstalled.addListener(refreshAllTabs);
chrome.runtime.onStartup.addListener(refreshAllTabs);

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'sync' || !changes.region) return;
  await cacheClear();
  await refreshAllTabs();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handlers = {
    checkUrl: () => checkUrl(message.url),
    checkSongLinks: () => checkSongLinks(message.hrefs ?? []),
  };
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler().then(sendResponse, (err) => sendResponse({ error: String(err?.message ?? err) }));
  return true; // keep the channel open for the async reply
});

import { DEFAULT_REGION, isValidRegion } from './lib/apple-music.js';

const SYMBOLS = { available: '✓', unavailable: '✕', unknown: '?' };

const regionInput = document.getElementById('region');
const regionNameEl = document.getElementById('region-name');
const currentEl = document.getElementById('current');
const linkInput = document.getElementById('link');
const pastedEl = document.getElementById('pasted');

function regionName(region) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(region.toUpperCase());
  } catch {
    return region.toUpperCase();
  }
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function verdictText(result) {
  const where = regionName(result.region);
  const what = result.item.kind === 'album' ? 'Album' : 'Song';
  if (result.status === 'available') return `${what} is available in ${where}`;
  if (result.status === 'unavailable') return `${what} is not available in ${where}`;
  return `Could not tell for ${where}`;
}

function render(container, result, emptyHint) {
  container.replaceChildren();
  if (!result || result.error) {
    container.append(el('p', { className: 'hint', textContent: result?.error ?? emptyHint }));
    return;
  }
  if (!result.supported) {
    container.append(el('p', { className: 'hint', textContent: emptyHint }));
    return;
  }

  container.append(
    el(
      'div',
      { className: 'verdict' },
      el('span', { className: `badge ${result.status}`, textContent: SYMBOLS[result.status] }),
      el('span', { textContent: verdictText(result) }),
    ),
    el('p', {
      className: 'detail',
      textContent: `Catalogue lookup: ${result.lookup.detail}. Page: ${result.page.detail}.`,
    }),
  );

  if (result.status === 'available' && result.shareUrl) {
    const button = el('button', { type: 'button', textContent: `Copy ${result.region.toUpperCase()} link` });
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(result.shareUrl);
      button.textContent = 'Copied';
    });
    container.append(button);
  }
}

async function check(url) {
  try {
    return await chrome.runtime.sendMessage({ type: 'checkUrl', url });
  } catch (err) {
    return { error: String(err?.message ?? err) };
  }
}

async function showCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const hint = 'Open a song or album on music.apple.com, or paste a link below.';
  if (!tab?.url) {
    render(currentEl, null, hint);
    return;
  }
  currentEl.replaceChildren(el('p', { className: 'hint', textContent: 'Checking…' }));
  render(currentEl, await check(tab.url), hint);
}

async function showPasted() {
  const url = linkInput.value.trim();
  if (!url) {
    pastedEl.replaceChildren();
    return;
  }
  pastedEl.replaceChildren(el('p', { className: 'hint', textContent: 'Checking…' }));
  render(pastedEl, await check(url), 'That is not an Apple Music song or album link.');
}

async function init() {
  const { region } = await chrome.storage.sync.get({ region: DEFAULT_REGION });
  regionInput.value = region.toUpperCase();
  regionNameEl.textContent = regionName(region);

  regionInput.addEventListener('input', async () => {
    const next = regionInput.value.trim().toLowerCase();
    if (!isValidRegion(next)) {
      regionNameEl.textContent = 'Two-letter country code';
      return;
    }
    regionNameEl.textContent = regionName(next);
    await chrome.storage.sync.set({ region: next });
    // The background clears its cache on this change; give it a moment.
    setTimeout(() => {
      showCurrentTab();
      showPasted();
    }, 150);
  });

  let debounce;
  linkInput.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(showPasted, 300);
  });

  await showCurrentTab();
}

init();

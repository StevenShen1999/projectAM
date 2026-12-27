// Content script: puts a ✓ / ✕ beside each track in Apple Music track lists
// (album pages, playlists, song pages), for the region chosen in the popup.

(() => {
  const ROW_SELECTOR = '[data-testid="track-list-item"], .songs-list-row';
  const LINK_SELECTOR = 'a[href*="/song/"]';
  const MARK_CLASS = 'amrc-mark';

  const SYMBOLS = { available: '✓', unavailable: '✕', unknown: '?' };

  const known = new Map(); // track link -> status
  const requested = new Set(); // track links already sent to the background
  let region = null;
  let timer = null;
  let observer = null;

  function regionName() {
    if (!region) return 'the chosen region';
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' }).of(region.toUpperCase());
    } catch {
      return region.toUpperCase();
    }
  }

  function describe(status) {
    if (status === 'available') return `Available in ${regionName()}`;
    if (status === 'unavailable') return `Not available in ${regionName()}`;
    return `Could not check availability in ${regionName()}`;
  }

  function render(link, status) {
    let mark = link.parentElement?.querySelector(`:scope > .${MARK_CLASS}`);
    if (!mark) {
      mark = document.createElement('span');
      mark.className = MARK_CLASS;
      link.insertAdjacentElement('afterend', mark);
    }
    if (mark.dataset.href === link.href && mark.dataset.status === status) return;
    mark.dataset.href = link.href;
    mark.dataset.status = status;
    mark.textContent = SYMBOLS[status];
    mark.title = describe(status);
    mark.setAttribute('aria-label', describe(status));
  }

  function alive() {
    // False once the extension is reloaded or removed while the page stays open.
    return Boolean(chrome.runtime?.id);
  }

  async function scan() {
    if (!alive()) {
      observer?.disconnect();
      return;
    }

    const wanted = [];
    for (const row of document.querySelectorAll(ROW_SELECTOR)) {
      const link = row.querySelector(LINK_SELECTOR);
      if (!link) continue;
      const status = known.get(link.href);
      if (status) render(link, status);
      else if (!requested.has(link.href)) wanted.push(link.href);
    }
    if (!wanted.length) return;

    for (const href of wanted) requested.add(href);
    let reply;
    try {
      reply = await chrome.runtime.sendMessage({ type: 'checkSongLinks', hrefs: wanted });
    } catch {
      reply = null;
    }
    if (!reply?.statuses) {
      // Let a later scan retry these.
      for (const href of wanted) requested.delete(href);
      return;
    }
    region = reply.region;
    for (const [href, status] of Object.entries(reply.statuses)) {
      known.set(href, status);
      // An unknown answer is shown, but may be asked again on the next scan.
      if (status === 'unknown') requested.delete(href);
    }
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(scan, 250);
  }

  function reset() {
    known.clear();
    requested.clear();
    for (const mark of document.querySelectorAll(`.${MARK_CLASS}`)) mark.remove();
    schedule();
  }

  // Apple Music renders and re-renders rows on the client, so watch the page.
  observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.region) reset();
  });

  schedule();
})();

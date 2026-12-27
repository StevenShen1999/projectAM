// Pure helpers for reading and rewriting Apple Music web links.
// No browser or extension APIs here, so this file runs under node for tests.

export const DEFAULT_REGION = 'ru';

const HOSTS = new Set(['music.apple.com', 'geo.music.apple.com', 'embed.music.apple.com']);
const DIGITS = /^\d+$/;

export function isValidRegion(region) {
  return typeof region === 'string' && /^[a-z]{2}$/.test(region);
}

/**
 * Parse an Apple Music link.
 *
 * Returns null when the input is not an Apple Music link at all. Otherwise
 * returns { storefront, type, item, url } where `item` is
 *   { kind: 'song', id, albumId? }  for /song/... and /album/...?i=<songId>
 *   { kind: 'album', id }           for /album/... without ?i=
 *   null                            for every other page (artist, playlist, ...)
 */
export function parseAppleMusicUrl(input) {
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!HOSTS.has(url.hostname)) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  // Links without a storefront segment resolve to the US store.
  let storefront = 'us';
  if (segments.length && /^[a-z]{2}$/i.test(segments[0])) {
    storefront = segments.shift().toLowerCase();
  }

  const type = segments[0] ?? null;
  const last = segments[segments.length - 1];
  let item = null;
  if (segments.length >= 2 && DIGITS.test(last)) {
    if (type === 'song') {
      item = { kind: 'song', id: last };
    } else if (type === 'album') {
      const songId = url.searchParams.get('i');
      item =
        songId && DIGITS.test(songId)
          ? { kind: 'song', id: songId, albumId: last }
          : { kind: 'album', id: last };
    }
  }

  return { storefront, type, item, url: url.href };
}

/** The same link, pointed at another storefront. This is the link to share. */
export function withStorefront(input, region) {
  const parsed = parseAppleMusicUrl(input);
  if (!parsed) return null;
  const url = new URL(parsed.url);
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length && /^[a-z]{2}$/i.test(segments[0])) segments.shift();
  url.hostname = 'music.apple.com';
  url.protocol = 'https:';
  url.pathname = '/' + [region, ...segments].join('/');
  return url.href;
}

/**
 * The page that proves an item exists in a storefront. For a song this is the
 * song's own page, not the album page with ?i=, because the album page can
 * exist while one of its tracks does not.
 */
export function probeUrl(item, region) {
  return `https://music.apple.com/${region}/${item.kind}/${item.id}`;
}

/** Song id from a track row link such as /au/song/birds/1053933994. */
export function songIdFromHref(href) {
  const match = /\/song\/(?:[^/?#]+\/)?(\d+)(?:[/?#]|$)/.exec(String(href));
  return match ? match[1] : null;
}

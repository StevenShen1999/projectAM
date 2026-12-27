// Decides whether a song or album can be played in a storefront, from two
// public signals:
//   1. Apple's lookup API: itunes.apple.com/lookup?id=<ids>&country=<region>
//   2. The HTTP status of the item's page on music.apple.com/<region>/...
// The fetch function is injected so the logic can be tested without a network.

import { probeUrl } from './apple-music.js';

export const Status = Object.freeze({
  AVAILABLE: 'available',
  UNAVAILABLE: 'unavailable',
  UNKNOWN: 'unknown',
});

const LOOKUP_CHUNK = 50;

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Ask the lookup API about several ids at once.
 * Returns a Map of id -> { status, detail }. Ids whose request failed map to
 * UNKNOWN, never to UNAVAILABLE.
 */
export async function lookupStatuses(ids, region, fetchFn = fetch) {
  const unique = [...new Set(ids.map(String))];
  const out = new Map();

  await Promise.all(
    chunk(unique, LOOKUP_CHUNK).map(async (group) => {
      let results = null;
      let failure = 'lookup request failed';
      try {
        const url = `https://itunes.apple.com/lookup?id=${group.join(',')}&country=${region}`;
        const res = await fetchFn(url, { credentials: 'omit' });
        if (res.ok) results = (await res.json()).results ?? [];
        else failure = `lookup returned HTTP ${res.status}`;
      } catch (err) {
        failure = `lookup request failed (${err?.message ?? err})`;
      }

      if (!results) {
        for (const id of group) out.set(id, { status: Status.UNKNOWN, detail: failure });
        return;
      }

      const found = new Map();
      for (const r of results) {
        // A track result also carries its collectionId, so key each result
        // only by its own id.
        const id = r.wrapperType === 'collection' ? r.collectionId : r.trackId;
        if (id != null) found.set(String(id), r);
      }
      for (const id of group) {
        const r = found.get(id);
        if (!r) {
          out.set(id, { status: Status.UNAVAILABLE, detail: 'not in the catalogue' });
        } else if (r.isStreamable === false) {
          out.set(id, { status: Status.UNAVAILABLE, detail: 'listed but not streamable' });
        } else {
          out.set(id, { status: Status.AVAILABLE, detail: 'in the catalogue' });
        }
      }
    }),
  );

  return out;
}

/** Fetch the item's page in the storefront and read the HTTP status. */
export async function pageStatus(item, region, fetchFn = fetch) {
  try {
    const res = await fetchFn(probeUrl(item, region), {
      method: 'HEAD',
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
    });
    if (res.status === 200) return { status: Status.AVAILABLE, detail: 'page loads' };
    if (res.status === 404) return { status: Status.UNAVAILABLE, detail: 'page not found' };
    return { status: Status.UNKNOWN, detail: `page returned HTTP ${res.status}` };
  } catch (err) {
    return { status: Status.UNKNOWN, detail: `page request failed (${err?.message ?? err})` };
  }
}

/**
 * Combine the two signals. They must agree for a firm answer; if only one of
 * them answered, its answer is used; if they disagree the result is UNKNOWN.
 */
export function combine(lookup, page) {
  if (lookup.status === Status.UNKNOWN && page.status === Status.UNKNOWN) return Status.UNKNOWN;
  if (lookup.status === Status.UNKNOWN) return page.status;
  if (page.status === Status.UNKNOWN) return lookup.status;
  return lookup.status === page.status ? lookup.status : Status.UNKNOWN;
}

/** Full check of one song or album, using both signals. */
export async function checkItem(item, region, fetchFn = fetch) {
  const [lookups, page] = await Promise.all([
    lookupStatuses([item.id], region, fetchFn),
    pageStatus(item, region, fetchFn),
  ]);
  const lookup = lookups.get(String(item.id));
  return { status: combine(lookup, page), lookup, page };
}

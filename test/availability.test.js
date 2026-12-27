import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Status, checkItem, combine, lookupStatuses, pageStatus } from '../src/lib/availability.js';

/** A fake fetch: `lookup` is the results array (or an Error / status), `page` is a status or Error. */
function fakeFetch({ lookup = [], page = 200 } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const reply = url.startsWith('https://itunes.apple.com/') ? lookup : page;
    if (reply instanceof Error) throw reply;
    if (typeof reply === 'number') return { ok: reply >= 200 && reply < 300, status: reply, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ resultCount: reply.length, results: reply }) };
  };
  fn.calls = calls;
  return fn;
}

const track = (trackId, extra = {}) => ({ wrapperType: 'track', kind: 'song', trackId, isStreamable: true, ...extra });

test('lookup: present and streamable is available, absent is unavailable', async () => {
  const fetchFn = fakeFetch({ lookup: [track(1)] });
  const out = await lookupStatuses(['1', '2'], 'ru', fetchFn);
  assert.equal(out.get('1').status, Status.AVAILABLE);
  assert.equal(out.get('2').status, Status.UNAVAILABLE);
  assert.equal(fetchFn.calls.length, 1);
  assert.equal(fetchFn.calls[0].url, 'https://itunes.apple.com/lookup?id=1,2&country=ru');
});

test('lookup: listed but not streamable is unavailable', async () => {
  const out = await lookupStatuses(['1'], 'ru', fakeFetch({ lookup: [track(1, { isStreamable: false })] }));
  assert.equal(out.get('1').status, Status.UNAVAILABLE);
});

test('lookup: an album result counts as available', async () => {
  const out = await lookupStatuses(['9'], 'ru', fakeFetch({ lookup: [{ wrapperType: 'collection', collectionId: 9 }] }));
  assert.equal(out.get('9').status, Status.AVAILABLE);
});

test('lookup: a track does not make its album id look available', async () => {
  const out = await lookupStatuses(['9'], 'ru', fakeFetch({ lookup: [track(1, { collectionId: 9 })] }));
  assert.equal(out.get('9').status, Status.UNAVAILABLE);
});

test('lookup: failures are unknown, never unavailable', async () => {
  for (const lookup of [403, 500, new Error('offline')]) {
    const out = await lookupStatuses(['1'], 'ru', fakeFetch({ lookup }));
    assert.equal(out.get('1').status, Status.UNKNOWN);
  }
});

test('lookup: ids are de-duplicated and sent in groups of 50', async () => {
  const ids = Array.from({ length: 120 }, (_, i) => String(i + 1));
  const fetchFn = fakeFetch({ lookup: [] });
  const out = await lookupStatuses([...ids, '1', '2'], 'ru', fetchFn);
  assert.equal(out.size, 120);
  assert.equal(fetchFn.calls.length, 3);
});

test('page: 200 available, 404 unavailable, anything else unknown', async () => {
  const item = { kind: 'song', id: '1' };
  assert.equal((await pageStatus(item, 'ru', fakeFetch({ page: 200 }))).status, Status.AVAILABLE);
  assert.equal((await pageStatus(item, 'ru', fakeFetch({ page: 404 }))).status, Status.UNAVAILABLE);
  assert.equal((await pageStatus(item, 'ru', fakeFetch({ page: 503 }))).status, Status.UNKNOWN);
  assert.equal((await pageStatus(item, 'ru', fakeFetch({ page: new Error('offline') }))).status, Status.UNKNOWN);
});

test('page: requests the song page in the region', async () => {
  const fetchFn = fakeFetch();
  await pageStatus({ kind: 'song', id: '1818147010', albumId: '1818147007' }, 'ru', fetchFn);
  assert.equal(fetchFn.calls[0].url, 'https://music.apple.com/ru/song/1818147010');
  assert.equal(fetchFn.calls[0].init.method, 'HEAD');
});

test('combine: agreement, one-sided answers and disagreement', () => {
  const s = (status) => ({ status });
  assert.equal(combine(s(Status.AVAILABLE), s(Status.AVAILABLE)), Status.AVAILABLE);
  assert.equal(combine(s(Status.UNAVAILABLE), s(Status.UNAVAILABLE)), Status.UNAVAILABLE);
  assert.equal(combine(s(Status.UNKNOWN), s(Status.UNAVAILABLE)), Status.UNAVAILABLE);
  assert.equal(combine(s(Status.AVAILABLE), s(Status.UNKNOWN)), Status.AVAILABLE);
  assert.equal(combine(s(Status.UNKNOWN), s(Status.UNKNOWN)), Status.UNKNOWN);
  assert.equal(combine(s(Status.AVAILABLE), s(Status.UNAVAILABLE)), Status.UNKNOWN);
  assert.equal(combine(s(Status.UNAVAILABLE), s(Status.AVAILABLE)), Status.UNKNOWN);
});

test('checkItem: both signals feed the verdict', async () => {
  const item = { kind: 'song', id: '1' };
  const ok = await checkItem(item, 'ru', fakeFetch({ lookup: [track(1)], page: 200 }));
  assert.equal(ok.status, Status.AVAILABLE);
  const gone = await checkItem(item, 'ru', fakeFetch({ lookup: [], page: 404 }));
  assert.equal(gone.status, Status.UNAVAILABLE);
  const split = await checkItem(item, 'ru', fakeFetch({ lookup: [], page: 200 }));
  assert.equal(split.status, Status.UNKNOWN);
});

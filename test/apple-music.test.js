import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isValidRegion,
  parseAppleMusicUrl,
  probeUrl,
  songIdFromHref,
  withStorefront,
} from '../src/lib/apple-music.js';

test('parses a song link', () => {
  const parsed = parseAppleMusicUrl('https://music.apple.com/au/song/fun-feat-tove-lo/1053934858');
  assert.equal(parsed.storefront, 'au');
  assert.deepEqual(parsed.item, { kind: 'song', id: '1053934858' });
});

test('parses an album link with ?i= as a song', () => {
  const parsed = parseAppleMusicUrl(
    'https://music.apple.com/au/album/any-love-of-any-kind-feat-bryce-dessner/1818147007?i=1818147010',
  );
  assert.deepEqual(parsed.item, { kind: 'song', id: '1818147010', albumId: '1818147007' });
});

test('parses an album link without ?i= as an album', () => {
  const parsed = parseAppleMusicUrl('https://music.apple.com/au/album/a-head-full-of-dreams/1053933969');
  assert.deepEqual(parsed.item, { kind: 'album', id: '1053933969' });
});

test('parses links without a slug or without a storefront', () => {
  assert.deepEqual(parseAppleMusicUrl('https://music.apple.com/ru/song/1053934858').item, {
    kind: 'song',
    id: '1053934858',
  });
  const noStore = parseAppleMusicUrl('https://music.apple.com/album/x/1053933969');
  assert.equal(noStore.storefront, 'us');
  assert.deepEqual(noStore.item, { kind: 'album', id: '1053933969' });
});

test('other Apple Music pages have no item', () => {
  for (const url of [
    'https://music.apple.com/au/artist/coldplay/471744',
    'https://music.apple.com/au/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb',
    'https://music.apple.com/au/new',
    'https://music.apple.com/',
  ]) {
    assert.equal(parseAppleMusicUrl(url).item, null, url);
  }
});

test('non Apple Music input is rejected', () => {
  for (const input of ['', 'not a url', 'https://example.com/au/song/x/1', 'chrome://extensions']) {
    assert.equal(parseAppleMusicUrl(input), null, input);
  }
});

test('withStorefront swaps the storefront and keeps the rest', () => {
  assert.equal(
    withStorefront('https://music.apple.com/au/album/slug/1818147007?i=1818147010', 'ru'),
    'https://music.apple.com/ru/album/slug/1818147007?i=1818147010',
  );
  assert.equal(
    withStorefront('https://music.apple.com/song/slug/1053934858', 'ru'),
    'https://music.apple.com/ru/song/slug/1053934858',
  );
  assert.equal(withStorefront('https://example.com/', 'ru'), null);
});

test('probeUrl points at the item itself, not the album', () => {
  assert.equal(
    probeUrl({ kind: 'song', id: '1818147010', albumId: '1818147007' }, 'ru'),
    'https://music.apple.com/ru/song/1818147010',
  );
  assert.equal(probeUrl({ kind: 'album', id: '1053933969' }, 'ru'), 'https://music.apple.com/ru/album/1053933969');
});

test('songIdFromHref reads track row links', () => {
  assert.equal(songIdFromHref('https://music.apple.com/au/song/birds/1053933994'), '1053933994');
  assert.equal(songIdFromHref('/au/song/1053933994?l=en'), '1053933994');
  assert.equal(songIdFromHref('https://music.apple.com/au/album/x/1053933969'), null);
});

test('isValidRegion accepts two lowercase letters only', () => {
  assert.ok(isValidRegion('ru'));
  for (const bad of ['RU', 'rus', 'r', '', null, 12]) assert.equal(isValidRegion(bad), false);
});

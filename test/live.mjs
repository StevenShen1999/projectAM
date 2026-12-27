// Live check against Apple's real endpoints. Not part of `npm test`.
import assert from 'node:assert/strict';

import { parseAppleMusicUrl } from '../src/lib/apple-music.js';
import { checkItem, lookupStatuses } from '../src/lib/availability.js';

const cases = [
  ['https://music.apple.com/au/song/fun-feat-tove-lo/1053934858', 'available'],
  ['https://music.apple.com/au/album/any-love-of-any-kind-feat-bryce-dessner/1818147007?i=1818147010', 'unavailable'],
  ['https://music.apple.com/au/album/a-head-full-of-dreams/1053933969', 'available'],
  ['https://music.apple.com/au/album/woodkid-for-death-stranding-2-on-the-beach/1818147007', 'unavailable'],
];

for (const [url, expected] of cases) {
  const { item } = parseAppleMusicUrl(url);
  const result = await checkItem(item, 'ru');
  console.log(result.status.padEnd(12), `lookup: ${result.lookup.detail}; page: ${result.page.detail}`, url);
  assert.equal(result.status, expected, url);
}

const batch = await lookupStatuses(['1053934858', '1818147010'], 'ru');
assert.equal(batch.get('1053934858').status, 'available');
assert.equal(batch.get('1818147010').status, 'unavailable');
console.log('live checks passed');

// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFile, compare, dimensions, maxBytes, fraction } from './compare.js';

import { align, byNumber, pageLabel } from './pairing.js';
import { pagePairs } from './raster.js';

const page = { width: 40, height: 40 };
const white = () => new Uint8ClampedArray(60 * 60 * 4).fill(255);
const diff = (a, b, tolerance = 0, out) => compare(page, page, a, b, tolerance, out);
test('match, strict greater-than channel threshold, and both ink directions', () => {
  const a = white(), b = white(), output = white();
  assert.equal(diff(a, b).status, 'Same');
  b[2] -= 16;
  assert.equal(diff(a, b, 16).changedPixels, 0);
  a[4] -= 17;
  const result = diff(a, b, 15, output);
  assert.equal(result.changedPixels, 2);
  assert.equal(fraction(result), '0.06%');
  assert.deepEqual([...output.slice(0, 8)], [0, 125, 117, 255, 213, 9, 87, 255]);
  assert.equal(diff(a, b, 16).changedPixels, 1);
  assert.equal(b[2], 239);
});
test('nearby ink joins across tiles, opposite page edges never touch', () => {
  const b = white();
  for (const [x, y] of [[59, 0], [0, 12], [11, 13], [13, 25], [24, 36]]) b[(y * 60 + x) * 4] = 0;
  assert.deepEqual(diff(white(), b).areas, [
    { x: 59, y: 0, width: 1, height: 1, pixels: 1 },
    { x: 0, y: 12, width: 25, height: 25, pixels: 4 },
  ]);
});
test('size and blank pages matter even when all pixels match', () => {
  const status = (a, b) => compare(a, b, white(), white(), 0).status;
  assert.equal(status(page, { ...page, height: 39.96 }), 'Changed');
  assert.equal(status(page, null), 'Removed');
  assert.equal(status(null, page), 'Added');
  assert.deepEqual(dimensions({ width: 20.3, height: 5 }, { width: 10, height: 30 }), { width: 31, height: 45 });
});
test('reject large inputs before allocating canvases', () => {
  checkFile({ size: maxBytes });
  for (const size of [0, maxBytes + 1]) assert.throws(() => checkFile({ size }));
  for (const width of [0, NaN, 2100, 5000]) assert.throws(() => dimensions({ width, height: width === 5000 ? 1 : 2000 }, null));
  assert.throws(() => diff(white(), new Uint8Array()));
});

// Each sample has an opaque, distinct patch of ink, or blank paper.
const ink = (x, value = 0) => {
  const pixels = new Uint8ClampedArray(32).fill(255);
  if (x >= 0) pixels.fill(value, x * 4, x * 4 + 3);
  return pixels;
};
const [a, b, c, d, blank] = [0, 1, 2, 3, -1].map(x => ink(x));
const labels = (left, right) => align(left, right).map(pageLabel);

test('content pairing finds inserted and removed pages even with edits after a shift', () => {
  assert.deepEqual(labels([a, b, c], [a, d, b, ink(2, 31)]), ['Page 1', 'B · Page 2', 'A2 → B3', 'A3 → B4']);
  assert.deepEqual(labels([a, blank, b, c], [a, b, c]), ['Page 1', 'A · Page 2', 'A3 → B2', 'A4 → B3']);
  assert.deepEqual(labels([a, b, c, d], [d, a, b, c]),
    ['B · Page 1', 'A1 → B2', 'A2 → B3', 'A3 → B4', 'A · Page 4']);
});

test('favor a direct replacement and the earliest position in a tie', () => {
  assert.deepEqual(align([a, b], [c, d]), byNumber(2, 2));
  assert.deepEqual(align([a, b, c], [ink(2, 230)]), byNumber(3, 1));
  assert.deepEqual(align([blank, blank], [blank]), byNumber(2, 1));
  assert.deepEqual(align([a, a], [a, a, a]), byNumber(2, 3));
  assert.deepEqual(labels([a, a, b], [a, b]), ['Page 1', 'A · Page 2', 'A3 → B2']);
});

test('every input page is compared exactly once, even across multiple gaps', () => {
  for (let n = 1; n <= 25; ++n) {
    const x = Array.from({ length: n }, (_, i) => ink(i % 8));
    const y = [blank, ...x.slice(1, 5), b, ...x.slice(7)];
    const pairs = align(x, y);
    assert.deepEqual(pairs.map(p => p.number), pairs.map((_, i) => i + 1));
    assert.ok(pairs.every(p => p.originalPage || p.revisionPage));
    for (const [pages, field] of [[x, 'originalPage'], [y, 'revisionPage']]) {
      assert.deepEqual(pairs.map(p => p[field]).filter(Boolean), pages.map((_, i) => i + 1));
    }
  }
});

test('positional mode skips previews and cancelled jobs release the thumbnail canvas', async () => {
  const docs = [{ count: 2 }, { count: 3 }];
  const signal = AbortSignal.abort();
  assert.deepEqual(await pagePairs(docs, 'number', signal), byNumber(2, 3));
  const sample = { width: 128 };
  await assert.rejects(pagePairs(docs, 'content', signal, () => sample), { name: 'AbortError' });
  assert.equal(sample.width, 0);
});

// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFile, compare, dimensions, maxBytes, fraction } from './compare.js';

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

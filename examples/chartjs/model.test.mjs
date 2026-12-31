// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { sample, parseWeek, period, report } from './model.mjs';

test('display the same fourteen counts in the chart and the weekly summary', () => {
  const week = report(sample);
  assert.equal(week.total, 10048);
  assert.equal(week.average, 1435);
  assert.equal(week.peak, 'Sat');
  assert.deepEqual(week.totals, [1073, 1194, 1337, 1289, 1552, 1924, 1679]);
  assert.match(week.note, /3,603 .*36%/);
});

test('weekend moves with the date, including New Year and leap days', () => {
  assert.deepEqual(period('2026-12-31').days, ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']);
  assert.equal(period('2026-12-31').range, 'Dec 31, 2026 – Jan 6, 2027');
  assert.match(report({ ...sample, start: '2026-12-31' }).note, /2,626/);
  assert.equal(period('2024-02-29').days[0], 'Thu');
  for (const date of ['2026-04-31', '2025-02-29', '', '0030-01-15', '2100-01-01']) {
    assert.throws(() => period(date));
  }
});

test('accept a spreadsheet block with Unix or Windows line endings', () => {
  for (const end of ['\n', '\r\n']) {
    const block = sample.rows.map(values => values.join('\t')).join(end) + end;
    assert.deepEqual(parseWeek(block), sample.rows);
    for (const prefix of ['=A1', '1e2', '3.1', '-2', '10000', '', 'a\tb']) {
      assert.throws(() => parseWeek(block.replace('621', prefix)));
    }
    assert.throws(() => parseWeek(block + '9\t4'));
    assert.throws(() => parseWeek(block.trim().split(end).slice(1).join(end)));
  }
});

test('ties, all zeros, upper bounds and invalid names', () => {
  const rows = sample.rows.map(() => [9999, 9999]);
  assert.equal(report({ ...sample, rows }).total, 139986);
  assert.equal(report({ ...sample, rows }).peak, 'Tie');
  const none = report({ ...sample, rows: rows.map(() => [0, 0]) });
  assert.equal(none.peak, 'None');
  assert.doesNotMatch(none.note, /NaN|Infinity/);
  for (const series of [['A', 'a '], ['Total', 'B'], ['X', ''], ['123456789', 'B']]) {
    assert.throws(() => report({ ...sample, series }));
  }
});

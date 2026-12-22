// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, maxBytes, parseTable, report, replaceRows, selectColumns } from './table.mjs';

test('UTF-8 BOM, CRLF, escaped quotes, commas, embedded lines and final empty fields', () => {
  assert.deepEqual(parseTable('\ufeffID,Note,Day\r\n0001,"6"" board,\r\nblue",\r\n\r\n0002,,May'), {
    header: ['ID', 'Note', 'Day'], rows: [['0001', '6" board,\nblue', ''], ['0002', '', 'May']],
    separator: 'comma',
  });
  assert.deepEqual(parseTable('A\n""\n0\n').rows, [[''], ['0']]);
  assert.deepEqual(parseTable('A,B\n,\n').rows, [['', '']]);
});

test('spreadsheet separator detection is based on unquoted header fields', () => {
  assert.equal(parseTable('A\t"b,c"\tD\nx\ty\tz').separator, 'tab');
  assert.deepEqual(parseTable('A;B\r=1+1;1,25').rows, [['=1+1', '1,25']]);
  assert.throws(() => parseTable('A,B;C\nx,y;z'), /separator/);
  assert.deepEqual(parseTable('A,B;C\nx,y;z', 'semicolon').header, ['A,B', 'C']);
});

test('malformed records and oversized data fail instead of truncating', () => {
  for (const bad of ['A', 'A,B\none', 'A\nx"y', 'A\n"x', 'A\n"x"y', 'A\n\0']) {
    assert.throws(() => parseTable(bad));
  }
  assert.throws(() => parseTable('é'.repeat(maxBytes / 2 + 1)), /1048576 bytes/);
  assert.throws(() => parseTable('A\n' + 'a'.repeat(241)), /240/);
  assert.throws(() => parseTable('x,'.repeat(16) + 'y\n0'), /16/);
  const table = 'A\n' + '1\n'.repeat(200);
  assert.equal(parseTable(table).rows.length, 200);
  assert.throws(() => parseTable(table + '2'), /200/);
});

test('select by position, never interpolate fields or include excluded values', () => {
  const raw = parseTable('A,A,\nsecret,<img src=x>,"one\ntwo"');
  assert.throws(() => selectColumns(raw, [], '', 5));
  const data = selectColumns(raw, [1, 2], '</h1>&', 5);
  const html = report(data);
  assert.ok(!JSON.stringify(data).includes('secret'));
  assert.doesNotMatch(html, /secret|<img/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&lt;\/h1&gt;&amp;/);
  assert.match(html, /one<br>two/);
  assert.throws(() => report({ ...data, capacity: 1 }));
  assert.throws(() => report({ ...data, rows: [['one']] }));
  assert.throws(() => report({ ...data, header: ['x'.repeat(61), 'b'] }));
});

test('repeat only the key column and cover the full width in both orientations', () => {
  for (let n = 1; n <= 16; n++) {
    for (const orientation of ['auto', 'portrait', 'landscape']) {
      const { capacity, landscape } = layout({ theme: 'ink', orientation }, n);
      assert.equal(landscape, orientation === 'auto' ? n > 5 : orientation === 'landscape');
      const header = Array.from({ length: n }, (_, i) => 'head' + i);
      const html = report({ header, title: '', rows: [header], capacity });
      const sections = Math.max(1, Math.ceil((n - 1) / (capacity - 1)));
      assert.equal(html.split('<table>').length - 1, sections);
      assert.equal(html.split('<td>head0</td>').length - 1, sections);
      for (const name of header.slice(1)) assert.equal(html.split('<td>' + name + '</td>').length, 2);
    }
  }
});

test('updates preserve printed order and reject missing, duplicate or blank headings', () => {
  const data = selectColumns(parseTable('ID,Amount\n012,35'), [0, 1], 'Sales', 5);
  const updated = replaceRows(data, parseTable('Amount,Other,ID\n24,private,013'));
  assert.deepEqual(updated, { ...data, rows: [['013', '24']] });
  for (const text of ['ID\n12', 'ID,Amount,Amount\n14,11,12', 'ID,Amount,\n1,2,3']) {
    assert.throws(() => replaceRows(data, parseTable(text)), /headings/);
  }
  assert.throws(() => replaceRows({ ...data, header: ['ID', 'ID'] }, data));
});

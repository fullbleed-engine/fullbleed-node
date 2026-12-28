// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { prepareTable } from 'fullbleed/table';
import { fields, maxBytes, readWorkbook, selectTable } from './workbook.mjs';
import { report } from './report.mjs';

function workbook(rows, properties = {}) {
  const book = XLSX.utils.book_new();
  const sheet = Object.assign(XLSX.utils.aoa_to_sheet(rows), properties);
  XLSX.utils.book_append_sheet(book, sheet, 'Public');
  for (const visibility of [1, 2]) {
    const extra = XLSX.utils.aoa_to_sheet([['Private'], ['Secret']]);
    XLSX.utils.book_append_sheet(book, extra, 'Private ' + visibility);
    XLSX.utils.book_set_sheet_visibility(book, visibility, visibility);
  }
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true, cellStyles: true });
}

const parse = (...args) => readWorkbook(XLSX, workbook(...args))[0];
const selection = (sheet, header = 1) => ({ sheet: sheet.name, header, columns: fields(sheet, header) });

test('uses display values and saved results without serializing formula text', () => {
  const sheet = parse([
    ['Ref', 'Date', 'Total', 'Status'],
    [{ t: 'n', v: 7, z: '"RX-"0000' }, { t: 'n', v: 46174, z: 'mmm dd' },
      { t: 'n', v: 24.5, z: '"$"0.00', f: 'A2*3.5' }, false],
  ]);
  const table = selectTable(sheet, selection(sheet));
  assert.deepEqual(table.rows, [['RX-0007', 'Jun 01', '$24.50', 'FALSE']]);
  assert.deepEqual(table.numeric, [true, true, true, false]);
  assert.equal(table.formulas, 1);
  assert.ok(!JSON.stringify(sheet).includes('A2*3.5'));
});

test('omits hidden and very hidden sheets, hidden rows and columns, and blank rows', () => {
  const result = readWorkbook(XLSX, workbook([
    ['Title'], [], ['Ref', 'Private', 'Name'], ['1', 'Secret', 'Ada'], ['2', 'x', 'Secret'],
    [null, 'Secret'], ['3', null, '   '],
  ], { '!cols': [{}, { hidden: true }], '!rows': Array(4).fill({}).concat({ hidden: true }) }));
  assert.equal(result.length, 1);
  const [sheet] = result;
  assert.deepEqual(sheet.columns.map(c => c.letter), ['A', 'C']);
  assert.deepEqual(selectTable(sheet, selection(sheet, 3)).rows, [['1', 'Ada'], ['3', '']]);
  assert.doesNotMatch(JSON.stringify(sheet), /Secret|Private/);
  assert.throws(() => fields(sheet, 5), /visible row/);
});

test('selects duplicate and empty headings by position and skips unselected values', () => {
  const sheet = parse([['Amount', 'Amount', null, 'Note'], [1, 2, 0, 'Private'], [null, 9, null, 'Only']]);
  const s = selection(sheet);
  assert.equal(s.columns[2].header, '');
  s.columns = [s.columns[2], s.columns[0]];
  assert.deepEqual(selectTable(sheet, s).rows, [['0', '1']]);
  assert.throws(() => selectTable(sheet, { ...s, columns: [] }), /Select 1/);
  assert.throws(() => selectTable(sheet, { ...s, columns: s.columns.concat(s.columns) }), /once/);
});

test('fails closed when the chosen schema changes or becomes hidden', () => {
  const rows = [['Ref', 'Name'], [4, 'Kepler']];
  const s = selection(parse(rows));
  assert.throws(() => selectTable(undefined, s), /missing or hidden/);
  assert.throws(() => selectTable(parse([['Name', 'Ref'], [1, 4]]), s), /Column A changed/);
  assert.throws(() => selectTable(parse(rows, { '!cols': [{}, { hidden: true }] }), s), /Column B/);
  assert.throws(() => selectTable(parse([['Ref'], [1]]), s), /Column B/);
  const replaced = parse([['Ref', 'Name'], [9, 'New']]);
  assert.deepEqual(selectTable(replaced, s).rows, [['9', 'New']]);
});

test('rejects a missing cached formula only in a selected field', () => {
  const sheet = parse([['Item', 'Cost'], ['Ink', { t: 'n', f: '3+2' }]]);
  const s = selection(sheet);
  assert.throws(() => selectTable(sheet, s), /B2 has no saved/);
  s.columns.pop();
  assert.deepEqual(selectTable(sheet, s).rows, [['Ink']]);
});

test('accepts headings below a merged title and rejects merges in selected data', () => {
  const sheet = parse([['Title'], ['ID', 'Value'], ['R1', 200]],
    { '!merges': [XLSX.utils.decode_range('A1:B1')] });
  assert.throws(() => selectTable(sheet, selection(sheet)), /Merged/);
  assert.deepEqual(selectTable(sheet, selection(sheet, 2)).rows, [['R1', '200']]);
});

test('treats markup as text in cells, headings and titles', () => {
  const sheet = parse([['<b>name</b>'], ['<img src=x>']]);
  const s = selection(sheet);
  const { html } = report(prepareTable, selectTable(sheet, s),
    { ...s, title: '<script>t</script>', paper: 'A4', orientation: 'portrait', theme: 'field' });
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<script|<img|<b>/);
});

test('rejects unsuitable inputs before preparing a report', () => {
  const bytes = workbook([['Header'], [0]]);
  for (const data of [new Uint8Array(maxBytes + 1), Buffer.from('a,b'), bytes.slice(0, -5)]) {
    assert.throws(() => readWorkbook(XLSX, data), /xlsx workbook/);
  }
  const oversized = Buffer.from(bytes);
  oversized.writeUInt32LE(30 * 1024 * 1024, bytes.readUInt32LE(bytes.length - 6) + 24);
  assert.throws(() => readWorkbook(XLSX, oversized), /20 MB/);
  assert.throws(() => parse([['Header']]), /No visible table/);
  assert.throws(() => parse([['Ref'], Array(129).fill('ID')]), /128 columns/);
  const sheet = parse([['Header'], ...Array.from({ length: 501 }, (_, i) => [i])]);
  assert.throws(() => selectTable(sheet, selection(sheet)), /500 rows/);
});

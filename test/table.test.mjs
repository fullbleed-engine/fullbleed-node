// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderTablePdf, renderPdf, FullbleedError } from 'fullbleed';
import { prepareTable, prepareCsv } from 'fullbleed/table';

const require = createRequire(import.meta.url);
const clip = [{ id: '004', item: 'Ledger <A> & B', count: 2, internal: 'omit' }];
const options = {
  title: 'Orders & returns', subtitle: 'Updated\nnightly', theme: 'studio',
  columns: ['id', { key: 'item', header: 'Product' },
    { header: 'Packs', value: row => row.count * 3, align: 'right' }],
};

test('projects only selected fields, escapes values and preserves zeroes and newlines', () => {
  const [record] = clip;
  const hidden = { ...record, get internal() { throw new Error('Do not read me'); } };
  const prepared = prepareTable([hidden], options);
  assert.deepEqual(prepared, require('fullbleed/table').prepareTable(clip, options));
  const { html } = prepared;
  for (const text of ['004', 'Ledger &lt;A&gt; &amp; B', '>6</td>', 'Product', 'fb-right',
    'Orders &amp; returns', 'Updated<br>nightly', 'scope="col"']) assert(html.includes(text), text);
  assert(!html.includes('omit'));
  assert(!html.includes('<A>'));
  const special = prepareTable([['<img src=x>', 0, false, null]], { columns: ['<p>', 'b', 'c', 'd'] });
  assert.match(special.html, /&lt;img src=x&gt;.*>0<.*>false<.*><\/td>/);
  assert(!special.html.includes('<p>'));
  assert.equal(special.defaultStyles, false);
});

test('splits wide reports, evaluates cells once and repeats leading columns', () => {
  const calls = [];
  const data = [{ n: 0 }, { n: 1 }];
  const columns = Array.from({ length: 8 }, (_, i) => ({
    header: 'C' + i,
    value: (row, index) => {
      assert.equal(index, row.n);
      calls.push([index, i]);
      return 'R' + index + 'V' + i;
    },
  }));
  const result = prepareTable(data, { columns, columnsPerPage: 4, repeatColumns: 2 });
  assert.equal(calls.length, 16);
  assert.equal(new Set(calls.map(pair => pair.join('.'))).size, 16);
  assert.equal(result.html.match(/<table /g).length, 3);
  for (const row of data) {
    for (let i = 0; i < columns.length; i++) {
      assert.equal(result.html.split('R' + row.n + 'V' + i).length - 1, i < 2 ? 3 : 1);
    }
  }
  assert.match(result.html, /SECTION 3 OF 3/);
  assert.equal(prepareTable(data, { columns, repeatColumns: 0 }).html.split('R0V0').length, 2);
  assert.equal(prepareTable(data, { columns: ['n'] }).html.split('<table ').length, 2);
});

test('rejects ambiguous rows, inherited keys, unsafe option coercion and invalid data', () => {
  for (const input of [[], [null], [1], [Object.create({ id: 'secret' })],
    [{ id: NaN }], [{ id: undefined }], [{ id: Infinity }], [{ id: {} }],
    [{ id: '\0' }], [{ id: '\udc00' }], [{ id: 'x'.repeat(481) }], new Array(2), [[1, 2]]]) {
    assert.throws(() => prepareTable(input, { columns: ['id'] }), TypeError);
  }
  for (const change of [
    { columns: [] }, { columns: Array(65).fill('id') }, { columns: ['missing'] },
    { columns: [{ header: 'ID', value: () => ({}), key: 'id' }] },
    { columns: [{ header: 'x', value: async () => 'secret' }] },
    { columns: [{ key: 'id', align: 'row' }] }, { columns: [{ key: 'id', header: ' ' }] },
    { theme: '__proto__' }, { paper: 'small' }, { compact: 1 }, { css: 1 }, { raw: true },
    { orientation: 'land' }, { columnsPerPage: 1 }, { columnsPerPage: 9 },
    { repeatColumns: -1 }, { columnsPerPage: 2, repeatColumns: 2 },
  ]) assert.throws(() => prepareTable(clip, { ...options, ...change }), TypeError);
  assert.throws(() => prepareTable([['x']], { columns: [{ key: 'id', header: 'ID' }] }), TypeError);
  assert.throws(() => prepareTable([{ a: 1 }], { columns: ['b'] }), /Row 1.*column 1/);
  assert.throws(() => prepareTable([{ a: 'é' }], { columns: ['a'], css: 'é'.repeat(2_000_001) }), /UTF-8/);
});

test('Node convenience, CommonJS and explicit browser input print identical PDFs', async () => {
  const [record] = clip;
  const data = Array.from({ length: 64 }, (_, i) => ({ ...record, id: 'K' + i, internal: 'A' }));
  const config = { ...options, paper: 'Letter', orientation: 'landscape', css: 'th {background: #024188}' };
  const result = await renderTablePdf(data, config);
  assert(result.pages >= 3);
  assert.equal(result.missingGlyphs, 0);
  assert.deepEqual(result.pdf, (await renderPdf(prepareTable(data, config))).pdf);
  const revised = data.map(row => ({ ...row, internal: 'B' }));
  assert.deepEqual(result.pdf, (await require('fullbleed').renderTablePdf(revised, config)).pdf);
  revised[0].item = 'Different';
  assert(!result.pdf.equals((await renderTablePdf(revised, config)).pdf));
});

test('a failed table does not poison later jobs', async () => {
  for (const input of [undefined, {}, { columns: ['missing'] }, { ...options, html: '' },
    { ...options, defaultStyles: true }, { ...options, mystery: 1 }]) {
    await assert.rejects(renderTablePdf(clip, input),
      error => error instanceof FullbleedError && error.code === 'INVALID_INPUT');
  }
  const { pdf, pages, previews } = await renderTablePdf([['0004', 3]], {
    columns: ['Stock', { header: 'Count', align: 'right' }], previewDpi: 72,
  });
  assert.equal(pages, 1);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(previews.length, 1);
});

test('CSV and TSV keep text, quotes and leading zeroes in both module systems', () => {
  const source = '\ufeff\r\nSKU;"Part; name";Quantity;Cost\r\n0007;"Oak, 6""\r\n<blue> & white";=1+1;PRIVATE\r\n';
  const columns = ['SKU', 'Quantity', 'Part; name'];
  const selected = prepareTable([['0007', '=1+1', 'Oak, 6"\n<blue> & white']], { columns });
  assert.deepEqual(prepareCsv(source, { columns }), selected);
  assert.deepEqual(require('fullbleed/table').prepareCsv(source, { delimiter: 'semicolon', columns }), selected);
  assert.deepEqual(prepareCsv('ID\tNotes\tQty\n01\t"two\twords"\t\n'), prepareTable(
    [['01', 'two\twords', '']], { columns: ['ID', 'Notes', 'Qty'] }));
  assert.deepEqual(prepareCsv('A;B,C\n"x,y",z\n', { delimiter: 'comma' }), prepareTable(
    [['x,y', 'z']], { columns: ['A;B', 'C'] }));
  assert(!selected.html.includes('PRIVATE'));
  assert(selected.html.includes('&lt;blue&gt; &amp; white'));
});

test('CSV selections fail closed across schema changes and never treat names as properties', () => {
  const columns = ['__proto__', 'constructor', '1'];
  const expected = prepareTable([['A', 'B', 'C']], { columns });
  assert.deepEqual(prepareCsv('1,Extra,constructor,__proto__\nC,hidden,B,A', { columns }), expected);
  assert.deepEqual(prepareCsv('__proto__,constructor,1\nA,B,C', { columns }), expected);
  for (const selection of [[], undefined, null, 'id', ['id', 'id'], ['ID'], [' id'], [0], Array(1)]) {
    assert.throws(() => prepareCsv('id,secret\n001,PRIVATE', { columns: selection }), /column/i);
  }
  for (const source of ['id,id\n1,2', 'id,\n1,2', 'id, \n1,2']) {
    assert.throws(() => prepareCsv(source, { columns: ['id'] }), /unique, nonempty/);
  }
  assert.throws(() => prepareCsv('id\n1', { colums: ['id'] }), /Unknown table option/);
  assert.throws(() => prepareCsv('ID\n1', { delimiter: 'constructor' }), /separator/);
  assert.throws(() => prepareCsv(null), /text/);
  assert.throws(() => prepareCsv('ID\n1', null), /options/);
});

test('CSV rejects malformed and over-limit input before layout without leaking row data', () => {
  for (const source of ['A,B\nPRIVATE', 'A\n"CLOSED"PRIVATE', 'A\n"PRIVATE', 'A\nx"PRIVATE', 'A\n\0PRIVATE']) {
    assert.throws(() => prepareCsv(source), e => !e.message.includes('PRIVATE'));
  }
  assert.throws(() => prepareCsv('a;b,c\n1;2,3'), /separator/);
  assert.throws(() => prepareCsv('A,B\n'), /at least one/);
  assert.throws(() => prepareCsv('A\n' + 'x'.repeat(481)), /480/);
  assert.throws(() => prepareCsv('A\n' + '1\n'.repeat(10_001)), /10000/);
  assert.throws(() => prepareCsv('h,'.repeat(64) + 'id\n1'), /64/);
  assert.throws(() => prepareCsv('é'.repeat(2_000_001)), /4000000/);
  const data = 'Item,Price\n' + '0017,10.20\n'.repeat(201);
  assert(prepareCsv(data).css.includes('"201 rows"'));
});

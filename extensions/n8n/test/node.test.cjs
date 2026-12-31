// SPDX-License-Identifier: MIT
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run, example } = require('./harness.cjs');
const { FullbleedPdf } = require('../FullbleedPdf.node.js');
const { invoice } = require('../invoice.cjs');
const record = example.invoice.invoice;
const line = { description: 'Cup', quantity: 3, unitPrice: '0.10' };

test('valid USD amounts, no interpolation or floating point arithmetic', () => {
  const html = invoice({ ...record, customer: '<b>A & B</b>', items: [line] });
  assert.match(html, /&lt;b&gt;A &amp; B&lt;\/b&gt;/);
  assert.match(html, /\$0\.30/);
  assert.match(invoice(JSON.stringify(record)), /\$434\.50/);
  assert.match(invoice({ ...record, items: [{ ...line, unitPrice: '0.00' }] }), /\$0\.00/);
});

test('reject bad dates, invalid quantities, extra financial fields and unsafe amounts', () => {
  for (const bad of [
    null, '{}', '{', [], { ...record, date: '2026-02-29' }, { ...record, seller: '' },
    { ...record, customer: 'X'.repeat(45) }, { ...record, currency: 'EUR' }, { ...record, tax: 1 },
    { ...record, items: [] }, { ...record, items: Array(101).fill(line) },
    ...[{ quantity: 0 }, { quantity: 10000 }, { quantity: 1.1 }, { quantity: '3' },
      { unitPrice: '0.1' }, { unitPrice: 1.1 }, { unitPrice: '1e+2' }, { unitPrice: '-0.10' },
      { discount: '1.00' }, { quantity: 11, unitPrice: '999999.99' }].map(change =>
        ({ ...record, items: [{ ...line, ...change }] })),
  ]) assert.throws(() => invoice(bad));
});

test('maps each input to its own file without losing binary data or JSON', async () => {
  const params = [{ ...example.invoice, field: 'pdfCopy', fileName: 'spaces in name' }, example.markdown, example.html];
  const result = await run(FullbleedPdf, params);
  assert.equal(result.length, 3);
  const documents = new Set();
  result.forEach((item, i) => {
    const file = item.binary[i ? 'data' : 'pdfCopy'];
    assert.equal(file.fileName, i ? params[i].fileName : 'spaces in name.pdf');
    assert.equal(file.mimeType, 'application/pdf');
    assert.equal(Buffer.from(file.data, 'base64').subarray(0, 5).toString(), '%PDF-');
    documents.add(file.data);
    assert.deepEqual(item.pairedItem, { item: i });
    assert.equal(item.json.id, i);
    assert.equal(item.binary.source.id, 'original' + i);
  });
  assert.equal(documents.size, 3);
  assert.deepEqual(await run(FullbleedPdf, []), []);
});

test('validation errors cannot overwrite files or publish private data', async () => {
  const bad = [
    { html: '' }, { html: 'X'.repeat(262145) }, { format: 'none' }, { css: 'x'.repeat(65537) },
    { format: 'markdown', markdown: '![secret](private-file.png)' }, { paper: 'A1' },
    ...['source', '__proto__', 'a.b', 'constructor', 'prototype', 'toString'].map(field => ({ field })),
    ...['../private', 'C:\\secret', 'nul.pdf', 'aux', '\n', 'x/'.repeat(10)].map(fileName => ({ fileName })),
  ].map(opts => ({ format: 'html', html: '<h1>PRIVATE</h1>', ...opts }));
  const entries = await run(FullbleedPdf, bad, { continue: true });
  entries.forEach((item, i) => {
    assert.equal(item.pairedItem.item, i);
    assert.ok(item.json.error.includes('item ' + (i + 1) + '.'));
    assert.doesNotMatch(item.json.error, /PRIVATE/);
    assert.equal(item.binary, undefined);
  });
  await assert.rejects(run(FullbleedPdf, bad), /item 1/);
});

test('a real page limit failure does not poison the next item', async () => {
  const oversized = { format: 'html', html: '<p style="break-after: page">PRIVATE</p>'.repeat(52) };
  const [bad, good] = await run(FullbleedPdf, [oversized, example.html], { continue: true });
  assert.match(bad.json.error, /50 pages/);
  assert.equal(bad.binary, undefined);
  assert.equal(good.pairedItem.item, 1);
  assert.equal(good.binary.data.fileName, 'pass-017.pdf');
});

test('cancellation stops the workflow and storage errors are redacted', async () => {
  const signal = AbortSignal.abort();
  await assert.rejects(run(FullbleedPdf, [example.invoice], { signal, continue: true }), { name: 'AbortError' });
  const [result] = await run(FullbleedPdf, [example.html], { continue: true, failStorage: true });
  assert.doesNotMatch(result.json.error, /PRIVATE/);
  assert.equal(result.binary, undefined);
});

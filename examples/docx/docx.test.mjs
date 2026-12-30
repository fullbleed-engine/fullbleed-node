// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { storeZip } from '../markdown/zip-store.js';
import { openArchive, maxBytes } from './archive.mjs';
import { readDocx } from './docx.mjs';
import { stylesheet } from './layout.mjs';

const sample = await readFile(new URL('alder-island.docx', import.meta.url));
const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const types = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
const word = body => `<w:document xmlns:w="${ns}"><w:body>${body}</w:body></w:document>`;
function doc(body, extra) {
  const items = { '[Content_Types].xml': types, 'word/document.xml': word(body), ...extra };
  return storeZip(Object.entries(items).map(([name, data]) => ({ name, bytes: Buffer.from(data) })));
}
const para = value => `<w:p><w:r><w:t>${value}</w:t></w:r></w:p>`;

test('embedded map, cell proportions, native styles and list markers survive', async () => {
  const result = await readDocx(sample, inflateRawSync);
  assert.deepEqual(result.notices, []);
  assert.deepEqual(result.counts, { paragraphs: 22, tables: 1, images: 1 });
  assert.match(result.html, /<h1>A day on Alder Island<\/h1>/);
  assert.match(result.html, /<h2>Three stops/);
  assert.match(result.html, /<strong>six-mile return trip<\/strong>/);
  assert.match(result.html, /<img src="assets\/picture-1.png" alt="The west pier/);
  assert.match(result.html, /<th style="width:64\.156%"/);
  assert.match(result.html, /<strong>•<\/strong>/);
  assert.deepEqual(Object.keys(result.assets), ['picture-1.png']);
  assert.equal(result.assets['picture-1.png'][0], 137);
});

test('XML names are independent of the prefix, input text stays text', async () => {
  const body = para('&lt;em&gt;Tom &amp; Jo&lt;/em&gt;');
  const result = await readDocx(doc('', { 'word/document.xml': word(body).replaceAll('w:', 'd:').replace('xmlns:w', 'xmlns:d') }));
  assert.equal(result.html, '<p>&lt;em&gt;Tom &amp; Jo&lt;/em&gt;</p>');
});

test('manual page breaks, inline styles and alternate headings', async () => {
  const styles = `<w:styles xmlns:w="${ns}"><w:style w:styleId="Trip"><w:basedOn w:val="Heading2"/></w:style></w:styles>`;
  const body = `<w:p><w:pPr><w:pStyle w:val="Trip"/></w:pPr>
    <w:r><w:rPr><w:i/><w:b w:val="false"/></w:rPr><w:t>Morning</w:t></w:r>
    <w:r><w:br w:type="page"/><w:t>Afternoon</w:t></w:r></w:p>`;
  assert.equal((await readDocx(doc(body, { 'word/styles.xml': styles }))).html,
    '<h3><em>Morning</em></h3><h3 class="new-page">Afternoon</h3>');
});

test('links, tracked edits, notes and unmatched drawings give explicit review notices', async () => {
  const body = `<w:p><w:hyperlink><w:r><w:t>Plain text</w:t></w:r></w:hyperlink>
    <w:del><w:r><w:delText>Old</w:delText></w:r></w:del>
    <w:ins><w:r><w:t>New</w:t></w:r></w:ins>
    <w:r><w:rPr><w:vanish/></w:rPr><w:t>Hidden</w:t></w:r>
    <w:r><w:drawing/></w:r></w:p>`;
  const result = await readDocx(doc(body, { 'word/header1.xml': 'Header' }));
  assert.equal(result.html, '<p>Plain textNew</p>');
  assert.equal(result.notices.length, 5);
  assert.deepEqual(result.assets, {});
});

test('numbered list overrides preserve the starting number', async () => {
  const numbers = `<w:numbering xmlns:w="${ns}">
    <w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
    <w:num w:numId="9"><w:abstractNumId w:val="3"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="4"/></w:lvlOverride></w:num>
  </w:numbering>`;
  const item = '<w:p><w:pPr><w:numPr><w:numId w:val="9"/></w:numPr></w:pPr><w:r><w:t>Item</w:t></w:r></w:p>';
  const { html } = await readDocx(doc(item + item, { 'word/numbering.xml': numbers }));
  assert.match(html, /<strong>4\.<\/strong>.*<strong>5\.<\/strong>/);
});

test('invalid, incomplete, oversized and empty files fail explicitly', async () => {
  for (const bytes of [sample.subarray(0, 200), Buffer.alloc(maxBytes + 1), doc(''),
    doc(para('x'.repeat(120001))), doc('<w:p>'), doc(para('x'), { 'word/vbaProject.bin': '' }),
    doc('', { 'word/document.xml': '<!DOCTYPE x>' + word(para('body')) }),
    doc(para('x'), { '[Content_Types].xml': types.replace('document.main', 'template.main') }),
    doc('<w:p>'.repeat(70) + '</w:p>'.repeat(70))]) {
    await assert.rejects(readDocx(bytes, inflateRawSync));
  }
});

test('check integrity before handing a part to the XML parser', async () => {
  const data = doc(para('Ferry'));
  data[Buffer.from(data).indexOf('Ferry')] = 83;
  await assert.rejects(openArchive(data).read('word/document.xml'));
  await assert.rejects(openArchive(sample, inflateRawSync).read('word/document.xml', 10));
});

test('print settings are constrained to known values', () => {
  assert.match(stylesheet(), /counter\(page\)/);
  assert.doesNotMatch(stylesheet({ numbers: false }), /counter\(page\)/);
  for (const options of [{ theme: 'constructor' }, { size: 'x' }, { paper: 'anything' }, { numbers: 'yes' }]) {
    assert.throws(() => stylesheet(options));
  }
});

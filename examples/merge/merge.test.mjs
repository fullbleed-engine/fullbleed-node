// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPdf } from 'fullbleed';
import { PDFArray, PDFDict, PDFDocument, PDFName, degrees } from 'pdf-lib';
import { checkSizes, limits, plan, selectPages } from './selection.mjs';
import { cover, sheetFor } from './cover.mjs';
import { countPages, mergePdfs } from './merge.mjs';
import { samples } from './sample.mjs';

test('page numbers are one-based and ranges preserve order', () => {
  assert.deepEqual(selectPages('', 3), [0, 1, 2]);
  assert.deepEqual(selectPages(' ', 3), [0, 1, 2]);
  assert.deepEqual(selectPages('5-4, 1 – 2, 3', 5), [4, 3, 0, 1, 2]);
  assert.deepEqual(selectPages('1, 7, 2', 7), [0, 6, 1]);
  for (const range of [0, '3-', '-2', '0', '4,', '2.1', '1 2', '4,3-5', '7', '3-6', '10000']) {
    assert.throws(() => selectPages(range, 5), RangeError);
  }
});

test('bounds are enforced before reading or expanding selections', async () => {
  for (const sizes of [[], [1, 0], [limits.bytes, 1], Array(11).fill(5)]) {
    assert.throws(() => checkSizes(sizes), RangeError);
  }
  assert.throws(() => plan([{ pages: 200, range: '1' }, { pages: 1 }], null), /200/);
  assert.throws(() => plan([{ pages: 1, name: ' ' }], 'Files'), /File 1/);
  assert.throws(() => plan([{ pages: 1, name: 'Test' }], 'W'.repeat(49)), RangeError);
  await assert.rejects(countPages(new Uint8Array([11, 34])), /Choose a PDF/);
  await assert.rejects(mergePdfs([]), /Choose 1 to 10/);
});

test('untrusted section text cannot introduce HTML', () => {
  const job = cover(plan([{ pages: 2, name: '<img src="remote">' }], 'A & B <works>'));
  assert(!job.html.includes('<img'));
  assert(job.html.includes('&lt;img src="remote"&gt;'));
  assert(job.html.includes('A &amp; B &lt;works&gt;'));
});

test('one page can be extracted without invoking a renderer', async () => {
  const original = await PDFDocument.create();
  original.addPage([100, 110]);
  const second = original.addPage([220, 130]);
  second.setRotation(degrees(90));
  second.setCropBox(4, 7, 190, 86);
  const bytes = await original.save();
  const result = await mergePdfs([{ bytes, range: '2' }], { renderPdf: () => assert.fail() });
  assert.equal(result.total, 1);
  const parsed = await PDFDocument.load(result.pdf);
  assert.equal(parsed.getPageCount(), 1);
  const only = parsed.getPage(0);
  assert.deepEqual(only.getSize(), second.getSize());
  assert.deepEqual(only.getCropBox(), second.getCropBox());
  assert.equal(only.getRotation().angle, 90);
  assert.equal(await countPages(bytes), 2);
});

test('forms and annotations fail explicitly, links are omitted', async () => {
  const src = await PDFDocument.create();
  const page = src.addPage([120, 150]);
  const annot = src.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [2, 2, 30, 30] });
  page.node.addAnnot(src.context.register(annot));
  await assert.rejects(countPages(await src.save()), /static PDFs/);
  annot.set(PDFName.of('Subtype'), PDFName.of('Link'));
  const result = await mergePdfs([{ bytes: await src.save() }]);
  const out = await PDFDocument.load(result.pdf);
  assert.equal(out.getPage(0).node.Annots()?.size() ?? 0, 0);
  src.getForm().createTextField('customer');
  await assert.rejects(mergePdfs([{ bytes: await src.save() }]), /File 1: Use static/);
});

test('linked index points to actual output pages after selection', async () => {
  const [trail, map, journal] = await samples();
  const result = await mergePdfs([map, { ...trail, range: '2-1' }, journal],
    { title: 'Coast & forest', renderPdf });
  assert.equal(result.total, 5);
  const parsed = await PDFDocument.load(result.pdf);
  assert.equal(parsed.getPageCount(), 5);
  assert.equal(parsed.getTitle(), 'Coast & forest');
  assert.equal(parsed.getPage(1).getHeight(), 432);
  const links = parsed.getPage(0).node.Annots();
  assert.equal(links.size(), 3);
  const { height, top, step } = sheetFor(3);
  for (const [i, start] of [2, 3, 5].entries()) {
    const link = links.lookup(i, PDFDict);
    const dest = link.lookup(PDFName.of('Dest'), PDFArray);
    assert.equal(dest.get(0), parsed.getPage(start - 1).ref);
    const rect = link.lookup(PDFName.of('Rect'), PDFArray);
    assert.equal(rect.get(3).asNumber(), height - top - step * i);
  }
});

test('up to ten long titles fit one low-ink index, with no hidden extra pages', async () => {
  const src = await PDFDocument.create();
  src.addPage([120, 150]);
  const bytes = await src.save();
  const parts = Array.from({ length: limits.files }, () => ({ bytes, name: 'W'.repeat(limits.label) }));
  const { total, pdf } = await mergePdfs(parts, { title: parts[0].name, style: 'minimal', renderPdf });
  const parsed = await PDFDocument.load(pdf);
  assert.equal(total, 11);
  assert.equal(parsed.getPageCount(), total);
  assert.equal(parsed.getPage(0).node.Annots().size(), 10);
});

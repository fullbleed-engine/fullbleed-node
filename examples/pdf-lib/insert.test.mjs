// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { degrees, PDFDocument, rgb } from 'pdf-lib';
import { renderPdf } from 'fullbleed';
import { appendHtml, drawHtml, visiblePage } from './insert.mjs';

const note = {
  left: 17, top: 31, width: 90, height: 48,
  html: '<p>North</p>', css: 'p{margin:0;background:#bb1122;color:white;font:11pt/1.5 Inter}',
};
const create = () => PDFDocument.create({ updateMetadata: false });
const save = async (doc, name) => {
  const bytes = await doc.save({ updateFieldAppearances: false });
  if (process.env.CHECK_OUTPUT) await writeFile(join(process.env.CHECK_OUTPUT, name), bytes);
  return PDFDocument.load(bytes);
};

test('the top left follows a nonzero crop origin through all four page rotations', async () => {
  const doc = await create();
  for (const angle of [0, 90, 180, 270]) {
    const page = doc.addPage([300, 250]);
    page.setCropBox(27, 19, 212, 163);
    page.setRotation(degrees(angle));
    const { width, height } = visiblePage(page);
    assert.deepEqual([width, height], angle % 180 ? [163, 212] : [212, 163]);
    await drawHtml(page, renderPdf, note);
  }
  const output = await save(doc, 'rotations.pdf');
  assert.equal(output.getPageCount(), 4);
  assert.deepEqual(output.getPages().map(p => p.getRotation().angle), [0, 90, 180, 270]);
});

test('invalid coordinates and overflowing text fail before a note is drawn', async () => {
  const doc = await create();
  const page = doc.addPage([160, 96]);
  page.drawRectangle({ x: 0, y: 0, width: 8, height: 8, color: rgb(0.3, 0.5, 0.7) });
  const before = await doc.save();
  for (const change of [{left: -1}, {width: 0}, {height: NaN}, {top: 49}, {width: 144}]) {
    await assert.rejects(drawHtml(page, () => assert.fail('rendered invalid input'),
      { ...note, ...change }), /inside the visible page/);
  }
  await assert.rejects(drawHtml(page, renderPdf, { ...note, html: note.html.repeat(40) }),
    /Append pages/);
  const fake = () => renderPdf({ html: note.html, css: '@page {size: A4}' });
  await assert.rejects(drawHtml(page, fake, note), /requested size/);
  assert.deepEqual(await doc.save(), before);
});

test('a form stays readable and editable when adding notes and a multi-page appendix', async () => {
  const blank = await create();
  blank.setTitle('Survey notes');
  const field = blank.getForm().createTextField('Ranger');
  field.setText('Mira Chen');
  field.addToPage(blank.addPage([360, 420]), { x: 35, y: 40, width: 150, height: 30 });
  const doc = await PDFDocument.load(await blank.save(), { updateMetadata: false });
  await drawHtml(doc.getPage(0), renderPdf, note);
  const pages = await appendHtml(doc, renderPdf, {
    html: '<p>Station one</p><p style="break-before:page">Station two</p>',
    css: '@page {size: 260pt 300pt; margin: 20pt}',
  });
  assert.equal(pages.length, 2);
  const output = await save(doc, 'form.pdf');
  assert.equal(output.getTitle(), 'Survey notes');
  assert.equal(output.getPageCount(), 3);
  assert.equal(output.getPage(0).getWidth(), 360);
  assert.equal(output.getPage(1).getWidth(), 260);
  const existing = output.getForm().getTextField('Ranger');
  assert.equal(existing.getText(), 'Mira Chen');
  existing.setText('Ren');
  const revised = await PDFDocument.load(await output.save());
  assert.equal(revised.getForm().getTextField('Ranger').getText(), 'Ren');
});

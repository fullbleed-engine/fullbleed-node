// SPDX-License-Identifier: MIT
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { renderPdf } from 'fullbleed';
import { drawHtml, appendHtml } from './insert.mjs';
import { original } from './original.mjs';
import { html, css, box, appendix } from './notes.mjs';

// With no arguments, fill the reserved space on the sample page.
// With two file paths, append your trusted HTML to a copy of an existing PDF.
const args = process.argv.slice(2);
if (args.length !== 0 && args.length !== 2) {
  throw new Error('Usage: node sample.mjs [source.pdf notes.html]');
}
const bytes = args.length ? await readFile(args[0]) : await original();
const doc = await PDFDocument.load(bytes, { updateMetadata: false });
if (args.length) {
  const note = await readFile(args[1], 'utf8');
  await appendHtml(doc, renderPdf, { html: note, css: appendix + '\n' + css });
} else {
  await drawHtml(doc.getPage(0), renderPdf, { html, css, ...box });
}
const result = await doc.save({ updateFieldAppearances: false });
await writeFile('result.pdf', result, { flag: 'wx' });
console.log('Saved result.pdf');

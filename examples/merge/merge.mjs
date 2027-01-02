// SPDX-License-Identifier: MIT
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { checkSizes, limits, plan } from './selection.mjs';
import { cover, sheetFor } from './cover.mjs';

const key = PDFName.of;
const unsupported = 'Use static PDFs without forms, signatures, comments, attachments or layers.';

async function load(bytes) {
  if (!(bytes instanceof Uint8Array) || !new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
    throw new Error('Choose a PDF file.');
  }
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
  } catch {
    throw new Error('Could not read this PDF. Choose an undamaged file without a password.');
  }
  if (['AcroForm', 'Perms', 'Collection', 'OCProperties', 'AF'].some(k => doc.catalog.has(key(k))) ||
      doc.catalog.lookupMaybe(key('Names'), PDFDict)?.has(key('EmbeddedFiles'))) {
    throw new Error(unsupported);
  }
  const pages = doc.getPages();
  if (!pages.length || pages.length > limits.pages) throw new RangeError('Choose a PDF with 1 to 200 pages.');
  for (const page of pages) {
    const annotations = page.node.lookupMaybe(key('Annots'), PDFArray);
    for (let i = 0; i < (annotations?.size() ?? 0); i++) {
      if (annotations.lookup(i, PDFDict).lookup(key('Subtype')) !== key('Link')) throw new Error(unsupported);
    }
    // Links can reference pages omitted by a range. Import the static page
    // content only. This edits the in-memory parse, never the original bytes.
    page.node.delete(key('Annots'));
    page.node.delete(key('AA'));
    const { width, height } = page.getSize();
    if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw new Error('Invalid page size.');
  }
  return doc;
}

export async function countPages(bytes) {
  checkSizes([bytes.byteLength]);
  return (await load(bytes)).getPages().length;
}

function linkRows(out, sections) {
  const page = out.getPage(0);
  const { height, width, inset, top, step } = sheetFor(sections.length);
  for (const [i, section] of sections.entries()) {
    const y = height - top - i * step;
    const link = out.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [inset, y - step, width - inset, y],
      Border: [0, 0, 0], Dest: [out.getPage(section.start - 1).ref, 'Fit'],
    });
    page.node.addAnnot(out.context.register(link));
  }
}

/**
 * Make a new PDF from ordered { bytes, name, range? } entries.
 * Use title: null for selected pages only. Pass renderPdf from fullbleed
 * (or the browser renderer) when adding a linked contents page.
 */
export async function mergePdfs(parts, { title = null, renderPdf, style = 'landscape' } = {}) {
  checkSizes(parts.map(p => p.bytes.byteLength));
  const docs = [];
  let count = 0;
  for (const [i, part] of parts.entries()) {
    try {
      const doc = await load(part.bytes);
      count += doc.getPages().length;
      if (count > limits.pages) throw new RangeError('Choose at most 200 source pages in total.');
      docs.push(doc);
    } catch (error) {
      throw new Error(`File ${i + 1}: ${error.message}`);
    }
  }
  const order = plan(parts.map(({ name, range }, i) => ({
    name, range, pages: docs[i].getPages().length,
  })), title);
  const output = await PDFDocument.create({ updateMetadata: false });
  if (title !== null) {
    if (typeof renderPdf !== 'function') throw new TypeError('Pass a Fullbleed renderPdf function for the contents page.');
    const { pdf } = await renderPdf(cover(order, style));
    const sheet = sheetFor(order.sections.length);
    const index = await PDFDocument.load(pdf, { updateMetadata: false });
    const [first] = index.getPages();
    if (index.getPageCount() !== 1 || first.getWidth() !== sheet.width || first.getHeight() !== sheet.height) {
      throw new Error('The contents must fit on one Letter page.');
    }
    const [page] = await output.copyPages(index, [0]);
    output.addPage(page);
    output.setTitle(order.title);
  }
  for (const [i, section] of order.sections.entries()) {
    const pages = await output.copyPages(docs[i], section.indices);
    for (const page of pages) output.addPage(page);
  }
  if (title !== null) linkRows(output, order.sections);
  const pdf = await output.save();
  return { pdf, ...order };
}

// SPDX-License-Identifier: MIT
import { createRenderer } from 'fullbleed/browser';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { getDocument, GlobalWorkerOptions } from './pdf.js';
import { appendHtml, drawHtml, visiblePage } from './insert.mjs';
import { box, html, css, appendix } from './notes.mjs';

GlobalWorkerOptions.workerSrc = new URL('./worker.js', location.href).href;
const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', location.href) });
const el = id => document.getElementById(id);
const alert = document.querySelector('[role=alert]');
const save = el('download');
const status = el('status');
const fields = Object.keys(box);
let source, sizes, result, url, timer, abort;
let revision = 0, fileRevision = 0, viewRevision = 0;
let shown = 1, total = 1;

function message(text = '') {
  alert.hidden = !text;
  alert.textContent = text;
}

function navigation() {
  el('prev').disabled = shown <= 1;
  el('next').disabled = shown >= total;
  el('page').textContent = shown + ' / ' + total;
}

// Paint the same bytes the download uses. Keep ownership of the originals
// because PDF.js transfers its input buffer to the preview worker.
async function preview(number) {
  const ticket = ++viewRevision;
  const original = el('before').checked;
  const file = original ? source : result;
  if (!file) return;
  const load = getDocument({ data: file.slice(), useWasm: false, maxImageSize: 16_000_000 });
  try {
    const doc = await load.promise;
    if (ticket !== viewRevision) return;
    total = doc.numPages;
    shown = Math.max(1, Math.min(total, number));
    navigation();
    const page = await doc.getPage(shown);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1800 / Math.max(size.width, size.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    if (ticket !== viewRevision) return;
    const sheet = el('sheet');
    sheet.width = canvas.width;
    sheet.height = canvas.height;
    sheet.getContext('2d').drawImage(canvas, 0, 0);
    sheet.hidden = false;
    status.textContent = (original ? 'Original' : 'Output PDF') + '  ·  '
      + Math.ceil(file.length / 1024) + ' KB';
  } catch {
    if (ticket !== viewRevision) return;
    el('sheet').hidden = true;
    status.textContent = 'Preview unavailable. Check the downloaded file.';
  } finally {
    await load.destroy();
  }
}

function invalidate() {
  ++revision;
  ++viewRevision;
  clearTimeout(timer);
  abort?.abort();
  if (url) URL.revokeObjectURL(url);
  url = result = undefined;
  save.removeAttribute('href');
  save.setAttribute('aria-disabled', 'true');
  el('before').checked = false;
  el('before').disabled = true;
  el('prev').disabled = el('next').disabled = true;
  message();
}

function schedule(delay = 300) {
  invalidate();
  const append = el('append').checked;
  el('geometry').hidden = append;
  el('appendHelp').hidden = !append;
  status.textContent = 'Updating PDF…';
  const id = revision;
  timer = setTimeout(() => render(id, append), delay);
}

async function render(id, append) {
  abort = new AbortController();
  const { signal } = abort;
  const renderPdf = opts => renderer.renderPdf({ ...opts, signal });
  try {
    // Always start from a fresh document. Edits must not stack up on the page.
    const doc = await PDFDocument.load(source, { updateMetadata: false });
    if (id !== revision) return;
    const index = el('number').valueAsNumber - 1;
    const note = { html: el('html').value, css: el('css').value };
    if (!note.html.trim()) throw new Error('Enter HTML to place on the page.');
    if (append) {
      await appendHtml(doc, renderPdf, { ...note, css: appendix + '\n' + note.css });
    } else {
      if (!Number.isInteger(index) || !sizes[index]) throw new Error('Choose an existing page.');
      const rect = Object.fromEntries(fields.map(key => [key, el(key).valueAsNumber]));
      await drawHtml(doc.getPage(index), renderPdf, { ...note, ...rect });
    }
    const bytes = await doc.save({ updateFieldAppearances: false });
    if (id !== revision) return;
    result = bytes;
    url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    save.href = url;
    save.removeAttribute('aria-disabled');
    el('before').disabled = false;
    await preview(append ? sizes.length + 1 : index + 1);
  } catch (error) {
    if (id !== revision) return;
    el('sheet').hidden = true;
    el('page').textContent = '—';
    status.textContent = 'Check the editor';
    message(error.message);
  }
}

function geometry() {
  const size = sizes[el('number').valueAsNumber - 1];
  el('dimensions').textContent = sizes.length + (sizes.length === 1 ? ' page' : ' pages')
    + (size ? ' · ' + Math.round(size.width) + ' × ' + Math.round(size.height) + ' pt' : '');
}

function defaults(keepText = false) {
  el('number').value = 1;
  const size = sizes[0];
  // Start an unfamiliar document in append mode to avoid covering its contents.
  const custom = !el('sample').hidden;
  const rect = custom ? { left: 0, top: 0, width: Math.floor(size.width),
    height: Math.min(180, Math.floor(size.height)) } : box;
  for (const key of fields) el(key).value = rect[key];
  el(custom ? 'append' : 'place').checked = true;
  if (!keepText) {
    el('html').value = html;
    el('css').value = css;
  }
  el('markup').checked = true;
  tab();
  geometry();
  schedule(0);
}

async function open(file) {
  const id = ++fileRevision;
  invalidate();
  el('editor').disabled = true;
  el('sheet').hidden = true;
  status.textContent = 'Opening PDF…';
  try {
    if (file?.size > 10_000_000) throw new Error('Choose a PDF under 10 MB.');
    const input = file || await fetch('./original.pdf');
    const bytes = new Uint8Array(await input.arrayBuffer());
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    if (id !== fileRevision) return;
    if (doc.getPageCount() > 100 || doc.getPageCount() === 0) {
      throw new Error('Choose a PDF with 1 to 100 pages.');
    }
    if (doc.context.enumerateIndirectObjects().some(([, object]) =>
      object instanceof PDFDict && object.has(PDFName.of('ByteRange')))) {
      throw new Error('Use the unsigned original. Editing a signed PDF invalidates its signature.');
    }
    sizes = doc.getPages().map(visiblePage);
    source = bytes;
    el('sample').hidden = !file;
    el('base').hidden = !!file;
    el('filename').textContent = file?.name || 'larch-pass.pdf';
    el('number').max = sizes.length;
    el('editor').disabled = false;
    defaults(!!file && !!el('html').value);
  } catch (error) {
    if (id !== fileRevision) return;
    el('sample').hidden = false;
    el('base').hidden = true;
    el('filename').textContent = 'Choose another PDF';
    el('dimensions').textContent = '';
    status.textContent = 'No PDF loaded';
    message(error instanceof RangeError || /^(Choose a PDF|Use the unsigned)/.test(error.message)
      ? error.message : 'Could not read this PDF. Choose a valid, unencrypted PDF.');
  }
}

function tab() {
  el('css').hidden = el('markup').checked;
  el('html').hidden = !el('css').hidden;
}

el('file').onchange = event => {
  const [file] = event.target.files;
  if (file) open(file);
  event.target.value = '';
};
el('markup').onchange = el('rules').onchange = tab;
el('sample').onclick = () => open();
el('reset').onclick = () => defaults();
el('number').oninput = () => { geometry(); schedule(); };
el('place').onchange = el('append').onchange = () => schedule(0);
for (const key of [...fields, 'html', 'css']) el(key).oninput = () => schedule();
el('before').onchange = () => preview(shown);
el('prev').onclick = () => preview(shown - 1);
el('next').onclick = () => preview(shown + 1);
el('project').href = PROJECT_URL;
open();

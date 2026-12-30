// SPDX-License-Identifier: MIT
import { createRenderer } from './runtime/client.js';
import { stylesheet } from './layout.mjs';
import { sources } from './sources.js';
import { storeZip } from './zip-store.js';

const $ = id => document.getElementById(id);
const renderer = createRenderer({ assetBaseUrl: new URL('./runtime/', import.meta.url) });
const form = $('options'), modal = document.querySelector('dialog');
const encoder = new TextEncoder();
const sample = 'alder-island.docx';
let name, parsed, sampleBytes, importing, rendering, snapshot, pdf, previews = [], position = 0;

function status(text, error = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', error);
  $('blank').textContent = error ? 'No PDF available. Check the file or choose the sample.' : text;
}

function display() {
  const image = $('page'), zoom = $('zoom').value;
  position = Math.max(0, Math.min(previews.length - 1, position));
  $('previous').disabled = position < 1;
  $('next').disabled = position + 1 >= previews.length;
  $('count').textContent = previews.length ? `Page ${position + 1} of ${previews.length}` : 'Preview';
  $('canvas').dataset.zoom = zoom;
  $('canvas').scrollTo(0, 0);
  $('blank').hidden = !!previews.length;
  image.hidden = !previews.length;
  if (!previews.length) {
    image.removeAttribute('src');
    return;
  }
  image.alt = 'Printed page ' + (position + 1) + ' of ' + previews.length;
  if (image.src !== previews[position]) image.src = previews[position];
  if (zoom === 'detail') image.width = Math.round(image.naturalWidth * 1.5);
  else image.removeAttribute('width');
}

function discard() {
  rendering?.abort();
  rendering = null;
  snapshot = null;
  $('project').disabled = true;
  $('pdf').removeAttribute('href');
  $('pdf').setAttribute('aria-disabled', 'true');
  if (pdf) URL.revokeObjectURL(pdf);
  pdf = null;
  const last = position;
  for (const src of previews) URL.revokeObjectURL(src);
  previews = [];
  display();
  position = last;
}

async function print() {
  if (!parsed) return;
  discard();
  const options = {
    theme: form.elements.theme.value, paper: form.elements.paper.value,
    size: form.elements.size.value, numbers: form.elements.numbers.checked,
  };
  const job = rendering = new AbortController();
  status('Typesetting the PDF…');
  try {
    const result = await renderer.renderPdf({
      html: parsed.html, css: stylesheet(options), assets: parsed.assets, signal: job.signal,
      maxPages: 50, previewDpi: 108, timeoutMs: 60000,
    });
    if (job !== rendering) return;
    if (result.missingGlyphs) throw new Error('The bundled fonts cannot print every character in this draft.');
    previews = result.previews.map(bytes => URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
    pdf = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
    $('pdf').href = pdf;
    $('pdf').download = name.slice(0, -5) + '.pdf';
    $('pdf').removeAttribute('aria-disabled');
    snapshot = options;
    $('project').disabled = false;
    display();
    const size = Math.ceil(result.pdf.length / 1024);
    status(`PDF ready · ${result.pages} ${result.pages === 1 ? 'page' : 'pages'} · ${size} KiB`);
  } catch (error) {
    if (job !== rendering) return;
    discard();
    status(error.message || 'Could not print this file. Try a shorter draft.', true);
  }
}

function parse(buffer, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./reader.js', import.meta.url), { type: 'module' });
    const end = (error, doc) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(doc);
    };
    const cancel = () => end('Cancelled');
    const timer = setTimeout(() => end('This file took too long to open. Try a shorter draft.'), 12000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => end(data.error, data.document);
    worker.onerror = () => end('Cannot open this document. Save it as a new .docx and try again.');
    worker.postMessage(buffer, [buffer]);
  });
}

async function getSample() {
  if (!sampleBytes) {
    const response = await fetch('./' + sample);
    if (!response.ok) throw new Error('The sample could not load. Choose your own Word file.');
    sampleBytes = new Uint8Array(await response.arrayBuffer());
  }
  return sampleBytes;
}

async function open(file, multiple = false) {
  importing?.abort();
  const job = importing = new AbortController();
  parsed = null;
  discard();
  position = 0;
  $('warnings').replaceChildren();
  $('warnings').hidden = true;
  name = file ? file.name : sample;
  $('fileName').textContent = name;
  $('reset').hidden = !file;
  $('sampleTag').hidden = !!file;
  status(file ? 'Reading your Word file…' : 'Opening the sample…');
  try {
    if (multiple) throw new Error('Choose one Word document at a time.');
    if (file && !/\.docx$/i.test(name)) throw new Error('Choose a .docx file. For a .doc file, save a copy as .docx first.');
    if (file?.size > 8 * 1024 * 1024) throw new Error('Choose a .docx file up to 8 MiB.');
    const buffer = file ? await file.arrayBuffer() : (await getSample()).slice().buffer;
    if (job !== importing) return;
    const result = await parse(buffer, job.signal);
    if (job !== importing) return;
    parsed = result;
    for (const text of parsed.notices) {
      const p = document.createElement('p');
      p.textContent = text;
      $('warnings').append(p);
    }
    $('warnings').hidden = !parsed.notices.length;
    await print();
  } catch (error) {
    if (job !== importing) return;
    $('reset').hidden = false;
    status(error.message || 'This file could not be read.', true);
  }
}

$('drop').onclick = () => $('file').click();
$('file').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) open(file);
};
for (const type of ['dragover', 'dragleave', 'drop']) {
  document.addEventListener(type, event => {
    event.preventDefault();
    $('drop').classList.toggle('over', type === 'dragover');
    const files = event.dataTransfer?.files;
    if (type === 'drop' && files?.length) open(files[0], files.length !== 1);
  });
}
$('reset').onclick = () => open();
form.onchange = print;
form.onsubmit = event => event.preventDefault();
$('previous').onclick = () => { position--; display(); };
$('next').onclick = () => { position++; display(); };
$('zoom').onchange = display;
$('page').onload = display;
$('canvas').onkeydown = event => {
  if (event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault();
    $(event.key === 'PageUp' ? 'previous' : 'next').click();
  }
};
$('help').onclick = () => modal.showModal();
$('close').onclick = () => modal.close();

$('project').onclick = async () => {
  const settings = snapshot;
  if (!settings) return;
  try {
    const bytes = await getSample();
    if (settings !== snapshot) return;
    const files = { ...sources, 'settings.json': JSON.stringify(settings, null, 2) + '\n' };
    const entries = Object.entries(files).map(([name, text]) => ({ name, bytes: encoder.encode(text) }));
    entries.push({ name: sample, bytes });
    const link = document.createElement('a');
    link.download = 'fullbleed-docx.zip';
    link.href = URL.createObjectURL(new Blob([storeZip(entries)], { type: 'application/zip' }));
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    if (settings === snapshot) status('Starter unavailable. Try reloading the sample.', true);
  }
};

open();

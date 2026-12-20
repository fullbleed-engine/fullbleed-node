// SPDX-License-Identifier: MIT
import { createRenderer } from './runtime/client.js';
import samples from './samples.js';

const $ = id => document.getElementById(id);
const source = $('source');
const page = $('page');
const limit = 128 * 1024;
const drafts = { ...samples, own: '' };
let active = 'pass', revision = 0, beforeImport;
let pending, result, current = 0;

function download(bytes, type, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type }));
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function compile(html, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('./compile.js', { type: 'module', name: 'Tailwind CSS' });
    const abort = () => finish({ error: 'Cancelled' });
    const timer = setTimeout(() => finish({ error: 'Compiling took too long. Try fewer classes.' }), 15_000);
    function finish({ document, error }) {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      if (document) resolve(document);
      else reject(new Error(error || 'Could not load the compiler. Refresh and try again.'));
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => finish(event.data);
    worker.onerror = worker.onmessageerror = () => finish({});
    worker.postMessage(html);
  });
}

function clearPage() {
  if (page.hasAttribute('src')) URL.revokeObjectURL(page.src);
  page.removeAttribute('src');
  page.hidden = true;
  $('dimensions').textContent = '';
  $('number').textContent = 'Page —';
  $('prev').disabled = $('next').disabled = true;
}

function showPage(index) {
  clearPage();
  current = Math.min(index, result.pages - 1);
  const png = result.previews[current];
  $('prev').disabled = current === 0;
  $('next').disabled = current + 1 === result.pages;
  const label = 'Page ' + (current + 1) + ' of ' + result.pages;
  $('number').textContent = label;
  $('message').hidden = true;
  page.alt = label + ' of the printed HTML';
  page.src = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  page.hidden = false;
}

function message(status, text, error = false) {
  $('status').textContent = status;
  $('status').toggleAttribute('data-error', error);
  $('message').hidden = !text;
  $('message').textContent = text || '';
}

async function render(html, signal) {
  try {
    const renderer = createRenderer({ assetBaseUrl: './runtime/' });
    const job = await compile(html, signal);
    if (signal.aborted) return;
    const output = await renderer.renderPdf({ ...job, signal, maxPages: 10, previewDpi: 120 });
    if (signal.aborted) return;
    result = output;
    message('Ready');
    $('dimensions').textContent = (output.pdf.length / 1024).toFixed(1) + ' KiB PDF';
    $('pdf').disabled = false;
    showPage(current);
  } catch (error) {
    if (!signal.aborted) message('Check source', error.message, true);
  }
}

function update(delay = 450) {
  revision++;
  clearTimeout(pending?.timer);
  pending?.controller.abort();
  result = undefined;
  $('pdf').disabled = true;
  $('fileError').hidden = true;
  clearPage();
  const html = drafts[active] = source.value;
  const bytes = new Blob([html]).size;
  $('size').textContent = (bytes / 1024).toFixed(1) + ' KiB';
  $('save').disabled = !bytes;
  $('undo').hidden = active !== 'own' || beforeImport === undefined;
  if (!html.trim()) return message('Empty', 'Paste HTML or open a file to preview your document.');
  if (bytes > limit) return message('Too large', 'Keep your HTML under 128 KiB. You can still save this draft.', true);
  message('Printing…', 'Updating preview…');
  const controller = new AbortController();
  pending = { controller, timer: setTimeout(() => render(html, controller.signal), delay) };
}

function select(name) {
  active = $('sample').value = name;
  source.value = drafts[name];
  source.scrollTop = current = 0;
  update(0);
}

$('sample').onchange = event => select(event.target.value);
source.oninput = () => {
  beforeImport = undefined;
  update();
};
$('prev').onclick = () => showPage(current - 1);
$('next').onclick = () => showPage(current + 1);
$('pdf').onclick = () => {
  if (result) download(result.pdf, 'application/pdf', 'document.pdf');
};
$('save').onclick = () => download(source.value, 'text/plain;charset=utf-8', 'document.txt');
$('open').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const id = ++revision;
  try {
    if (file.size > limit) throw new Error('Choose a file up to 128 KiB.');
    const html = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (id !== revision) return;
    if (!html.trim() || html.includes('\0')) throw new Error('Choose a nonempty UTF-8 HTML file.');
    beforeImport = drafts.own || undefined;
    drafts.own = html;
    select('own');
  } catch (error) {
    if (id !== revision) return;
    $('fileError').textContent = error instanceof TypeError ? 'Choose UTF-8 text.' : error.message;
    $('fileError').hidden = false;
  }
};
$('undo').onclick = () => {
  drafts.own = beforeImport;
  beforeImport = undefined;
  select('own');
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('cmd').textContent);
    $('copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('cmd'));
    $('copy').textContent = 'Selected';
  }
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 2000);
};

select('pass');

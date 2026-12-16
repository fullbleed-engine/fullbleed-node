// SPDX-License-Identifier: MIT
import { createRenderer, version, engineVersion } from './fullbleed/client.js';
import { storeZip } from './zip-store.js';
import project from './project.js';
import { sample, overrides, stylesheet } from './print.js';

const $ = id => document.getElementById(id);
const md = $('markdown'), custom = $('custom'), theme = $('theme'), paper = $('paper');
const encoder = new TextEncoder();
const KiB = 1024, MiB = 1024 * KiB;
const pictures = [];
let font, output, controller, timer, renderer;
let revision = 0, page = 0, filename = 'estuary.md', dirty = false;
let activeFile = 0;
const renderCSS = () => stylesheet(theme.value, paper.value, font?.name, custom.value);
const fileBase = () => filename.replace(/\.(md|markdown|txt)$/i, '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 100) || 'document';

function status(text, kind = '', action = '') {
  $('status').textContent = text;
  $('status').dataset.kind = kind;
  $('action').hidden = !action;
  $('action').textContent = action;
}

function notice(text = '', kind = 'error') {
  $('notice').dataset.kind = kind;
  $('notice').hidden = !text;
  $('notice').textContent = text;
}

function save(bytes, type, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function selectPanel(css) {
  md.hidden = css;
  $('css-panel').hidden = !css;
  $('md-tab').setAttribute('aria-pressed', String(!css));
  $('css-tab').setAttribute('aria-pressed', String(css));
  $('save').querySelector('span').textContent = css ? 'Save CSS' : 'Save .md';
  $('save').title = css ? 'Save full print stylesheet' : 'Save Markdown';
  $('filename').textContent = css ? 'print.css' : filename;
}

function screen(edit) {
  $('workspace').dataset.screen = edit ? 'edit' : 'preview';
  $('edit-view').setAttribute('aria-pressed', String(edit));
  $('preview-view').setAttribute('aria-pressed', String(!edit));
}

function clearOutput(label) {
  if (output) URL.revokeObjectURL($('page').src);
  output = null;
  $('page').hidden = true;
  $('page').removeAttribute('src');
  $('waiting').textContent = label;
  $('waiting').hidden = false;
  $('position').textContent = '– / –';
  for (const id of ['download', 'export', 'zoom', 'prev', 'next']) $(id).disabled = true;
}

function showPage(index) {
  if (!output || index < 0 || index >= output.pages) return;
  page = index;
  const image = $('page');
  if (image.hasAttribute('src')) URL.revokeObjectURL(image.src);
  image.src = URL.createObjectURL(new Blob([output.previews[page]], { type: 'image/png' }));
  image.alt = 'Rendered PDF, page ' + (page + 1) + ' of ' + output.pages;
  image.hidden = false;
  $('waiting').hidden = true;
  $('position').textContent = (page + 1) + ' / ' + output.pages;
  $('prev').disabled = !page;
  $('next').disabled = page === output.pages - 1;
  $('stage').scrollTop = 0;
}

function parse(source, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parse.js', import.meta.url), { type: 'module' });
    const abort = () => done(null, 'Cancelled.');
    const timeout = setTimeout(() => done(null, 'Parsing took too long. Try a shorter document.'), 5000);
    function done(value, error) {
      clearTimeout(timeout);
      worker.terminate();
      signal.removeEventListener('abort', abort);
      if (error) reject(new Error(error));
      else resolve(value);
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => done(data, data.error);
    worker.onerror = () => done(null, 'Cannot load the Markdown converter. Check the connection and retry.');
    worker.postMessage({ source, pictures: pictures.map(({ name, path }) => ({ name, path })) });
  });
}

async function render(current) {
  const source = md.value;
  if (!source.trim()) {
    clearOutput('Enter Markdown to start a new page.');
    return status('Waiting for text.');
  }
  const job = new AbortController();
  controller = job;
  status('Rendering locally…', '', 'Cancel');
  try {
    if (encoder.encode(source).length > 200 * KiB || encoder.encode(custom.value).length > 32 * KiB) {
      throw new Error('Keep Markdown under 200 KiB and CSS under 32 KiB.');
    }
    const parsed = await parse(source, job.signal);
    if (current !== revision) return;
    const assets = Object.fromEntries(pictures.filter(p => parsed.used.includes(p.path)).map(p => [p.path, p.bytes]));
    renderer ??= createRenderer({ assetBaseUrl: new URL('./fullbleed/', import.meta.url) });
    const result = await renderer.renderPdf({
      html: parsed.html, css: renderCSS(), assets, fonts: font ? [font] : [],
      defaultStyles: false, previewDpi: 96, maxPages: 20, timeoutMs: 45_000, signal: job.signal,
    });
    if (current !== revision) return;
    output = { ...result, used: parsed.used };
    showPage(Math.min(page, result.pages - 1));
    $('download').disabled = $('export').disabled = $('zoom').disabled = false;
    const missing = parsed.skipped ? ' · ' + parsed.skipped + ' image label(s) only' : '';
    status('Ready · ' + result.pages + (result.pages === 1 ? ' page' : ' pages') +
      ' · ' + Math.ceil(result.pdf.byteLength / KiB) + ' KiB' + missing, 'ok');
  } catch (error) {
    if (current !== revision) return;
    const hints = {
      MISSING_GLYPHS: 'Some characters are missing. Attach a body font with the needed glyphs or change the text.',
      ENGINE_LOAD_FAILED: 'The engine could not load. Check your connection and retry.',
      TIMEOUT: 'Rendering timed out. Try a smaller image or a shorter document.',
      PAGE_LIMIT: 'This file exceeds the 20-page limit. Try a smaller section.',
      WORKER_FAILED: 'The PDF worker stopped. Try a smaller file or check the selected font.',
    };
    const message = hints[error.code] || error.message || 'Could not render this document.';
    clearOutput(message);
    status(message, 'error', 'Retry');
  } finally {
    if (controller === job) controller = null;
  }
}

function schedule(delay = 550, changed = true) {
  if (changed) dirty = true;
  const current = ++revision;
  clearTimeout(timer);
  controller?.abort();
  controller = null;
  clearOutput('Updating the preview…');
  notice();
  const count = md.value.match(/\S+/gu)?.length ?? 0;
  $('words').textContent = count.toLocaleString() + (count === 1 ? ' word' : ' words');
  status('Updating…');
  timer = setTimeout(() => render(current), delay);
}

function replaceSource(text, name, modified) {
  if (dirty && !confirm('Replace your edits, images, and font? Save a copy first if you need them.')) return;
  activeFile++;
  md.value = text;
  custom.value = overrides;
  filename = name;
  pictures.length = 0;
  setFont(null);
  theme.value = 'field';
  paper.value = 'A4';
  page = 0;
  dirty = modified;
  selectPanel(false);
  screen(true);
  md.scrollTop = 0;
  md.setSelectionRange(0, 0);
  schedule(0, false);
}

function setFont(next) {
  font = next;
  $('add-font').querySelector('span').textContent = font ? 'Change font' : 'Body font';
  $('remove-font').hidden = !font;
}

async function openFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const id = ++activeFile;
  const opening = revision;
  const isText = input.id === 'file', isFont = input.id === 'font-file';
  try {
    const budget = pictures.reduce((size, p) => size + p.bytes.length, 0) + (isFont ? 0 : font?.data.length ?? 0);
    if (isText && file.size > 200 * KiB) throw new Error('Open a Markdown file up to 200 KiB.');
    if (!isText && budget + file.size > 20 * MiB) throw new Error('Keep all local fonts and images under 20 MiB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (id !== activeFile) return;
    if (isText) {
      if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new Error('Choose a .md, .markdown or .txt file.');
      if (bytes.includes(0)) throw new Error('Choose a UTF-8 text file.');
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { throw new Error('Save the file as UTF-8 and try again.'); }
      return replaceSource(text, file.name, false);
    }
    if (revision !== opening) throw new Error('The document changed while reading the file. Select it again.');
    const signature = bytes.slice(0, 4).join();
    if (isFont) {
      const extension = { '0,1,0,0': 'ttf', '79,84,84,79': 'otf' }[signature];
      if (!extension) throw new Error('Choose a TTF or OTF font.');
      setFont({ name: 'body.' + extension, data: bytes });
    } else {
      const suffix = signature === '137,80,78,71' ? 'png' : bytes[0] === 255 && bytes[1] === 216 ? 'jpg' : null;
      if (!suffix || !/\.(png|jpe?g)$/i.test(file.name)) throw new Error('Choose a PNG or JPEG.');
      const name = file.name;
      const existing = pictures.find(p => p.name === name);
      if (existing) existing.bytes = bytes;
      else {
        if (pictures.length >= 12) throw new Error('Use at most 12 images per document.');
        pictures.push({ name, bytes, path: 'images/' + (pictures.length + 1) + '.' + suffix });
      }
      selectPanel(false);
      const encoded = encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29');
      if (![name, encoded].some(n => md.value.includes('](' + n + ')') || md.value.includes('](./' + n + ')'))) {
        const end = md.selectionEnd;
        md.setRangeText('\n\n![Image](' + encoded + ')\n\n', end, end, 'end');
        md.focus();
      }
    }
    schedule(0);
  } catch (error) {
    notice(error.message);
  }
}

function exportProject() {
  if (!output) return;
  const assets = pictures.filter(p => output.used.includes(p.path));
  const metadata = { pictures: assets.map(({ name, path }) => ({ name, path })), font: font?.name ?? null };
  const text = { ...project, 'document.md': md.value, 'print.css': renderCSS(),
    'assets.json': JSON.stringify(metadata, null, 2) + '\n' };
  const entries = Object.entries(text).map(([name, value]) => ({ name, bytes: encoder.encode(value) }));
  for (const p of assets) entries.push({ name: p.path, bytes: p.bytes });
  if (font) entries.push({ name: font.name, bytes: font.data });
  save(storeZip(entries), 'application/zip', fileBase() + '-project.zip');
  notice('Open START.md inside the ZIP for Node.js commands. Check included content and fonts before sharing.', 'ok');
}

for (const [id, target] of [['open-file','file'],['mobile-open','file'],['add-font','font-file'],['add-image','image-file']]) {
  $(id).onclick = () => $(target).click();
  $(target).onchange = () => openFile($(target));
}
$('remove-font').onclick = () => { setFont(null); schedule(0); };
$('edit-view').onclick = () => screen(true);
$('preview-view').onclick = () => screen(false);
$('md-tab').onclick = () => selectPanel(false);
$('css-tab').onclick = () => selectPanel(true);
$('save').onclick = () => md.hidden ? save(renderCSS(), 'text/css', fileBase() + '.css')
  : save(md.value, 'text/markdown', fileBase() + '.md');
$('clear').onclick = () => { replaceSource('', 'untitled.md', false); md.focus(); };
$('sample').onclick = () => { replaceSource(sample, 'estuary.md', false); $('workspace').scrollIntoView(); };
$('prev').onclick = () => showPage(page - 1);
$('next').onclick = () => showPage(page + 1);
$('zoom').onclick = () => {
  const wide = $('stage').classList.toggle('wide');
  $('zoom').setAttribute('aria-pressed', String(wide));
  $('zoom').textContent = wide ? 'Fit page' : 'Zoom in';
};
$('action').onclick = () => {
  if (!controller) return schedule(0, false);
  revision++;
  controller.abort();
  controller = null;
  clearOutput('Preview cancelled.');
  status('Cancelled.', '', 'Render again');
};
$('download').onclick = () => { if (output) save(output.pdf, 'application/pdf', fileBase() + '.pdf'); };
$('export').onclick = exportProject;
md.oninput = custom.oninput = () => schedule();
theme.onchange = paper.onchange = () => schedule(0);
window.addEventListener('beforeunload', event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
});
$('version').textContent = version + ' · Engine ' + engineVersion;
replaceSource(sample, filename, false);

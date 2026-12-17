// SPDX-License-Identifier: MIT
import { createRenderer, engineVersion, version } from '../fullbleed/client.js';
import { storeZip } from '../zip-store.js';
import { maxBytes, parseTable, selectColumns, layout, report } from './table.mjs';
import { project } from './project.js';

const sample = `Stock ID,Plant,Bed,Pot,On hand
PN-001,Coast oak,A1,5 gal,24
PN-002,Red alder,A1,5 gal,18
PN-003,Shore pine,A2,3 gal,36
PN-004,Vine maple,A2,3 gal,12
PN-005,Wild lilac,B1,2 gal,64
PN-006,Silk tassel,B1,2 gal,26
PN-007,Blue elder,B2,2 gal,20
PN-008,Snowberry,B2,1 gal,48
PN-009,Salal,B3,1 gal,72
PN-010,Wild rose,B3,1 gal,32
PN-011,Coast iris,C1,4 in,54
PN-012,Wood fern,C1,4 in,46
PN-013,Sea pink,C2,4 in,96
PN-014,Red sorrel,C2,4 in,34
PN-015,Beach sage,C3,4 in,38
PN-016,Wild ginger,C3,4 in,28
PN-017,Yarrow,D1,Plug,120
PN-018,Blue flax,D1,Plug,80
PN-019,Sea thrift,D2,Plug,60
PN-020,Red fescue,D2,Plug,150
PN-021,Tufted hairgrass,D3,Plug,90`;

const $ = id => document.getElementById(id);
const renderer = createRenderer({ assetBaseUrl: new URL('../fullbleed/', import.meta.url) });
const source = $('source');
const sheet = $('sheet');
const themes = [...document.querySelectorAll('[data-theme]')];
const font = 'DMSerifDisplay-Regular.ttf';
const boxes = () => [...$('columns').querySelectorAll('input')];
let table, previousHeader, example = false;
let pending, delay, output, page = 0, revision = 0;

function notify(message, state) {
  $('status').textContent = message;
  $('status').dataset.state = state;
  $('message').textContent = message;
}

function invalidate() {
  clearTimeout(delay);
  pending?.abort();
  output = null;
  if (sheet.src) URL.revokeObjectURL(sheet.src);
  sheet.removeAttribute('src');
  sheet.hidden = true;
  $('message').hidden = false;
  $('pages').textContent = '';
  for (const id of ['download', 'project', 'prev', 'next', 'fit']) $(id).disabled = true;
  return ++revision;
}

function showPage(number) {
  page = number;
  const count = output.pages;
  if (sheet.src) URL.revokeObjectURL(sheet.src);
  sheet.src = URL.createObjectURL(new Blob([output.previews[page]], { type: 'image/png' }));
  sheet.alt = 'Report page ' + (page + 1) + ' of ' + count;
  sheet.hidden = false;
  $('message').hidden = true;
  $('canvas').scrollTo(0, 0);
  $('pages').textContent = (page + 1) + ' / ' + count;
  $('prev').disabled = !page;
  $('next').disabled = page + 1 >= count;
  $('fit').disabled = false;
}

async function render(token, data, html, css) {
  pending = new AbortController();
  try {
    const result = await renderer.renderPdf({
      html, css, defaultStyles: false, maxPages: 24, previewDpi: 92,
      timeoutMs: 100_000, signal: pending.signal,
    });
    if (token !== revision) return;
    if (result.missingGlyphs || result.previews.length !== result.pages) throw new Error();
    output = { ...result, html, css, data };
    showPage(Math.min(page, result.pages - 1));
    $('download').disabled = $('project').disabled = false;
    notify((example ? 'Example · ' : '') + result.pages + (result.pages === 1 ? ' page' : ' pages') +
      ' ready. Both downloads contain only the selected columns.', 'ready');
  } catch (error) {
    if (token !== revision) return;
    const errors = {
      MISSING_GLYPHS: 'The fonts cannot print some characters. Check your text or deselect that column.',
      PAGE_LIMIT: 'This report exceeds 24 pages. Try compact rows or fewer columns.',
      TIMEOUT: 'Rendering timed out. Try a smaller table.',
      WORKER_FAILED: 'Could not load the engine. Check your connection, then edit a setting to retry.',
    };
    notify(errors[error.code] || 'Could not render the table. Try fewer rows or shorter values.', 'error');
  }
}

function update() {
  if (!table) return;
  const token = invalidate();
  const columns = boxes().flatMap((input, i) => input.checked ? [i] : []);
  $('all').disabled = columns.length === table.header.length;
  const paper = $('paper').value;
  const { capacity, css, landscape } = layout({
    paper, orientation: $('orientation').value, compact: $('compact').checked,
    theme: themes.find(b => b.getAttribute('aria-pressed') === 'true').dataset.theme,
  }, columns.length);
  $('format').textContent = (paper === 'a4' ? 'A4' : 'Letter') + ' · ' + (landscape ? 'Landscape' : 'Portrait');
  $('bands').hidden = columns.length <= capacity;
  $('bands').textContent = 'Wide table. The first selected column repeats in each section.';
  try {
    const data = selectColumns(table, columns, $('title').value, capacity);
    const html = report(data);
    notify('Rendering PDF on your device…', 'working');
    delay = setTimeout(() => render(token, data, html, css), 240);
  } catch (error) {
    notify(error.message, 'error');
  }
}

function chooseColumns(header) {
  if (previousHeader === JSON.stringify(header) && boxes().length) return;
  // An edit to a partial selection can change the meaning of a column position.
  // Require an explicit choice before making the changed table downloadable.
  const selectAll = boxes().every(box => box.checked);
  const labels = header.map((value, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const text = document.createElement('span');
    input.type = 'checkbox';
    input.checked = selectAll;
    const prefix = !value.trim() || header.indexOf(value) !== header.lastIndexOf(value);
    text.textContent = (prefix ? '#' + (index + 1) + ' ' : '') + value;
    label.title = text.textContent;
    label.append(input, text);
    return label;
  });
  $('columns').replaceChildren(...labels);
  previousHeader = JSON.stringify(header);
}

function readSource() {
  invalidate();
  table = null;
  $('size').textContent = '';
  $('bands').hidden = true;
  $('all').disabled = true;
  $('columns').hidden = true;
  $('format').textContent = 'Print preview';
  page = 0;
  if (!source.value.trim()) {
    notify('Paste cells or open a CSV or TSV file to begin.', 'empty');
    return;
  }
  try {
    table = parseTable(source.value, $('separator').value);
    chooseColumns(table.header);
    $('columns').hidden = false;
    $('size').textContent = table.rows.length + ' × ' + table.header.length + ' · ' + table.separator;
    update();
  } catch (error) {
    notify(error.message, 'error');
  }
}

function replaceSource(value, demo = false) {
  example = demo;
  source.value = value;
  $('separator').value = 'auto';
  $('title').value = demo ? 'Coastal nursery stock' : '';
  if (!value || demo || !previousHeader) {
    previousHeader = null;
    $('columns').replaceChildren();
  }
  readSource();
}

async function openFile(files) {
  if (!files?.length) return;
  const token = invalidate();
  const file = files[0];
  notify('Reading file…', 'working');
  try {
    if (files.length !== 1) throw new Error('Open one file at a time.');
    if (file.size > maxBytes) throw new Error('Choose a file up to 1 MiB.');
    const raw = await file.arrayBuffer();
    if (revision !== token) return;
    replaceSource(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch (error) {
    if (revision !== token) return;
    notify((error instanceof TypeError ? 'Choose a plain UTF-8 CSV or TSV.' : error.message) +
      ' The previous table is unchanged.', 'error');
  }
}

function download(bytes, type, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

async function exportProject() {
  const current = output;
  if (!current) return;
  $('project').disabled = true;
  try {
    const response = await fetch('../fullbleed/fonts/' + font);
    if (!response.ok) throw new Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (current !== output) return;
    const files = { ...project, 'data.json': JSON.stringify(current.data, null, 2) + '\n',
      'report.html': current.html.replace('<html>', '<html><head><meta charset="utf-8">' +
        '<link rel="stylesheet" href="print.css"></head>'),
      'print.css': current.css };
    const encoder = new TextEncoder();
    const entries = Object.entries(files).map(([name, text]) => ({ name, bytes: encoder.encode(text) }));
    entries.push({ name: font, bytes });
    download(storeZip(entries), 'application/zip', 'table-project.zip');
    notify('Open START.md in the ZIP to run your report with Python or Node.js.', 'ready');
  } catch {
    if (current === output) notify('Could not assemble the project. Check your connection and retry.', 'error');
  } finally {
    if (current === output) $('project').disabled = false;
  }
}

$('open').onclick = () => $('file').click();
$('file').onchange = event => {
  openFile([...event.target.files]);
  event.target.value = '';
};
const editor = document.querySelector('.editor');
document.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault();
    editor.classList.add('drag');
  }
});
document.addEventListener('dragleave', event => { if (!event.relatedTarget) editor.classList.remove('drag'); });
document.addEventListener('drop', event => {
  editor.classList.remove('drag');
  if (event.dataTransfer.files.length) {
    event.preventDefault();
    $('edit').click();
    openFile([...event.dataTransfer.files]);
  }
});
$('clear').onclick = () => { replaceSource(''); source.focus(); };
$('reset').onclick = () => replaceSource(sample, true);
source.onpaste = event => {
  if (example && source.value === sample && event.clipboardData?.types.includes('text/plain')) {
    event.preventDefault();
    replaceSource(event.clipboardData.getData('text/plain'));
  }
};
source.oninput = () => {
  if (example && $('title').value === 'Coastal nursery stock') $('title').value = '';
  example = false;
  readSource();
};
$('separator').onchange = readSource;
$('columns').onchange = update;
$('all').onclick = () => { boxes().forEach(box => { box.checked = true; }); update(); };
$('title').oninput = update;
for (const id of ['paper', 'orientation', 'compact']) $(id).onchange = update;
for (const theme of themes) theme.onclick = () => {
  for (const other of themes) other.setAttribute('aria-pressed', String(other === theme));
  update();
};
$('download').onclick = () => { if (output) download(output.pdf, 'application/pdf', 'report.pdf'); };
$('project').onclick = exportProject;
$('prev').onclick = () => showPage(page - 1);
$('next').onclick = () => showPage(page + 1);
$('fit').onclick = () => $('fit').setAttribute('aria-pressed', String($('canvas').classList.toggle('large')));
for (const id of ['edit', 'preview']) $(id).onclick = () => {
  $('workspace').dataset.view = id;
  for (const view of ['edit', 'preview']) $(view).setAttribute('aria-pressed', String(id === view));
};
$('version').textContent = 'Fullbleed ' + version + ' · Engine ' + engineVersion;
replaceSource(sample, true);

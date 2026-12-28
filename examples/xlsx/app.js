// SPDX-License-Identifier: MIT
import { createRenderer } from './runtime/client.js';
import { prepareTable } from './table.js';
import { storeZip } from '../zip-store.js';
import { maxBytes, fields, selectTable } from './workbook.mjs';
import { report } from './report.mjs';
import { files } from './project.js';

const $ = id => document.getElementById(id);
const choices = new WeakMap();
const renderer = createRenderer({ assetBaseUrl: new URL('./runtime/', import.meta.url) });
const dialog = document.querySelector('dialog');
const buttons = [...document.querySelectorAll('[data-theme]')];
let sheets = [], available = [], previews = [], position = 0, pdf, snapshot;
let task, delay, worker, loading = 0, theme = 'field', tableView = false, sample = false;

function message(text, error = false) {
  $('status').classList.toggle('error', error);
  $('status').textContent = text;
}

function show() {
  const exists = Boolean(previews[position]);
  $('rows').setAttribute('aria-pressed', tableView);
  $('preview').setAttribute('aria-pressed', !tableView);
  $('page').hidden = !exists || tableView;
  $('grid').hidden = !tableView || !$('grid').childElementCount;
  $('waiting').hidden = !$('page').hidden || !$('grid').hidden;
  $('prev').disabled = tableView || !position;
  $('next').disabled = tableView || position + 1 >= previews.length;
  $('zoom').disabled = tableView || !exists;
  $('counter').textContent = exists ? `${position + 1} / ${previews.length}` : '— / —';
  if (exists) {
    $('page').src = previews[position];
    $('page').alt = `Report page ${position + 1} of ${previews.length}`;
  }
}

function resetOutput() {
  task?.abort();
  task = null;
  clearTimeout(delay);
  if (pdf) URL.revokeObjectURL(pdf);
  previews.forEach(url => URL.revokeObjectURL(url));
  pdf = snapshot = null;
  previews = [];
  position = 0;
  $('project').disabled = true;
  $('pdf').removeAttribute('href');
  $('pdf').setAttribute('aria-disabled', 'true');
  $('note').hidden = true;
  $('waiting').textContent = 'Preparing preview…';
  for (const key of ['page', 'large']) $(key).removeAttribute('src');
  $('grid').replaceChildren();
  show();
}

function makeGrid(columns, rows) {
  const table = document.createElement('table');
  table.setAttribute('aria-label', 'Printable rows');
  const header = table.createTHead().insertRow();
  for (const column of columns) {
    const th = document.createElement('th');
    th.textContent = column.header || `Column ${column.letter}`;
    th.scope = 'col';
    header.append(th);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  $('grid').replaceChildren(table);
}

function sheet() { return sheets[$('sheet').selectedIndex]; }

function schedule() {
  resetOutput();
  const selected = [...$('columns').querySelectorAll('input:checked')].map(box => available[box.value]);
  $('count').textContent = `${selected.length} of ${available.length}`;
  const settings = {
    sheet: sheet().name, header: $('header').valueAsNumber, columns: selected,
    title: $('title').value, paper: $('paper').value, orientation: $('orientation').value, theme,
  };
  const saved = choices.get(sheet()) ?? { included: new Map() };
  const letters = new Set(selected.map(c => c.letter));
  for (const field of available) saved.included.set(field.letter, letters.has(field.letter));
  saved.header = $('header').value;
  saved.title = settings.title;
  choices.set(sheet(), saved);
  const current = new AbortController();
  task = current;
  message('Updating the report…');
  delay = setTimeout(async () => {
    try {
      if (!available.length) throw new Error('Choose a visible header row with values below it.');
      const data = selectTable(sheet(), settings);
      makeGrid(settings.columns, data.rows);
      if (data.formulas) {
        $('note').textContent = 'Uses saved formula results. Recalculate in Excel before printing.';
        $('note').hidden = false;
      }
      show();
      const result = await renderer.renderPdf({
        ...report(prepareTable, data, settings), signal: current.signal, previewDpi: 108,
        maxPages: 32, timeoutMs: 30000,
      });
      if (current !== task) return;
      if (result.missingGlyphs) throw new Error('Some characters need a font outside this demo. Review the Rows tab.');
      previews = result.previews.map(bytes => URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
      pdf = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
      $('pdf').href = pdf;
      $('pdf').removeAttribute('aria-disabled');
      snapshot = { settings, data };
      $('project').disabled = false;
      show();
      const wide = selected.length > (settings.orientation === 'portrait' ? 5 : 7);
      message(`${data.rows.length} ${data.rows.length === 1 ? 'row' : 'rows'} · ` +
        `${selected.length} ${selected.length === 1 ? 'column' : 'columns'} · ${result.pages} ${result.pages === 1 ? 'page' : 'pages'}` +
        (wide ? ' · First column repeats across sections' : ''));
    } catch (error) {
      if (task !== current) return;
      $('waiting').textContent = 'Preview unavailable';
      message(error.message, true);
    }
  }, 180);
}

function loadColumns() {
  const header = $('header').valueAsNumber;
  available = sheet().rows.some(r => r.number === header) ? fields(sheet(), header) : [];
  $('columns').replaceChildren();
  for (const [i, field] of available.entries()) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = i;
    box.checked = choices.get(sheet())?.included.get(field.letter) ?? true;
    const letter = document.createElement('small');
    letter.textContent = field.letter;
    label.append(box, letter, field.header || 'Untitled');
    $('columns').append(label);
  }
  schedule();
}

function chooseSheet() {
  const saved = choices.get(sheet());
  $('header').value = saved?.header ?? sheet().rows[0].number;
  $('header').max = sheet().rows.at(-1).number - 1;
  $('title').value = saved?.title ?? (sample && !$('sheet').selectedIndex ? 'Dispatch ledger' : sheet().name);
  loadColumns();
}

function parse(buffer) {
  return new Promise((resolve, reject) => {
    const parser = new Worker(new URL('./reader.js', import.meta.url), { type: 'module' });
    const finish = (error, data) => {
      clearTimeout(timer);
      parser.terminate();
      if (worker === parser) worker = null;
      if (error) reject(new Error(error)); else resolve(data);
    };
    const timer = setTimeout(() => finish('Reading took too long. Try a smaller workbook.'), 15000);
    worker = parser;
    parser.onmessage = ({ data }) => finish(data.error, data.sheets);
    parser.onerror = () => finish('Could not start the workbook reader. Reload and try again.');
    parser.postMessage(buffer, [buffer]);
  });
}

async function openWorkbook(file) {
  const request = ++loading;
  tableView = false;
  worker?.terminate();
  resetOutput();
  sheets = available = [];
  $('sheet').replaceChildren();
  $('columns').replaceChildren();
  $('header').value = $('title').value = $('count').textContent = '';
  $('settings').disabled = true;
  $('reset').disabled = true;
  $('file-error').hidden = true;
  $('filename').textContent = file?.name ?? 'example.xlsx';
  message('Reading workbook…');
  try {
    if (file && (!/\.xlsx$/i.test(file.name) || file.size > maxBytes)) {
      throw new Error('Choose an .xlsx workbook up to 5 MB.');
    }
    const buffer = file ? await file.arrayBuffer() : await fetch('example.xlsx').then(res => {
      if (!res.ok) throw new Error('Could not load the sample workbook.');
      return res.arrayBuffer();
    });
    if (request !== loading) return;
    const result = await parse(buffer);
    if (request !== loading) return;
    sheets = result;
    sample = !file;
    sheets.forEach((s, i) => $('sheet').add(new Option(s.name, i)));
    $('settings').disabled = false;
    chooseSheet();
  } catch (error) {
    if (request !== loading) return;
    $('file-error').textContent = error.message;
    $('file-error').hidden = false;
    $('waiting').textContent = 'Open a workbook or use the sample';
    message('Could not open workbook.', true);
  } finally {
    if (request === loading) $('reset').disabled = false;
  }
}

$('project').onclick = () => {
  if (!snapshot) return;
  const content = { ...files };
  for (const [key, value] of Object.entries(snapshot)) content[key + '.json'] = JSON.stringify(value, null, 2) + '\n';
  const encoder = new TextEncoder();
  const zip = storeZip(Object.entries(content).map(([name, text]) => ({ name, bytes: encoder.encode(text) })));
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  link.href = url;
  link.download = 'fullbleed-workbook.zip';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  message('ZIP includes selected values and settings. Review before sharing.');
};

$('open').onclick = () => $('file').click();
$('file').onchange = () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (file) openWorkbook(file);
};
$('reset').onclick = () => openWorkbook();
$('sheet').onchange = chooseSheet;
$('header').oninput = loadColumns;
$('columns').onchange = schedule;
$('title').oninput = schedule;
$('paper').onchange = $('orientation').onchange = schedule;
for (const key of ['all', 'none']) $(key).onclick = () => {
  for (const box of $('columns').querySelectorAll('input')) box.checked = key === 'all';
  schedule();
};
for (const button of buttons) button.onclick = () => {
  theme = button.dataset.theme;
  for (const item of buttons) item.setAttribute('aria-pressed', item === button);
  schedule();
};
for (const key of ['rows', 'preview']) $(key).onclick = () => { tableView = key === 'rows'; show(); };
$('prev').onclick = () => { position--; show(); };
$('next').onclick = () => { position++; show(); };
$('zoom').onclick = () => {
  $('large').src = $('page').src;
  $('large').alt = $('page').alt;
  dialog.showModal();
  dialog.scrollTop = 0;
};
$('close').onclick = () => dialog.close();
openWorkbook();

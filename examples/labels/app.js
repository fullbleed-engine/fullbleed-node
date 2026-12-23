// SPDX-License-Identifier: MIT
import { createRenderer, engineVersion, version } from './runtime/client.js';
import { storeZip } from '../zip-store.js';
import { documentFor, maxBytes, merge, parse, plan, stocks, suggest } from './labels.mjs';
import { project } from './project.js';

const $ = name => document.getElementById(name);
const source = $('source');
const layout = $('layout');
const paper = $('paper');
const image = $('sheet');
const renderer = createRenderer({ assetBaseUrl: new URL('./runtime/', import.meta.url) });
const styles = [...document.querySelectorAll('[data-style]')];
const buttons = ['pdf', 'project', 'proof', 'prev', 'next', 'zoom'];
let sample = '', signature = '', revision = 0, fileRevision = 0, timer, pending, output, page = 0;

function notify(message, state = 'ready') {
  $('status').textContent = message;
  $('status').dataset.state = state;
  $('message').textContent = message;
  $('error').textContent = state === 'error' ? message : '';
  $('error').hidden = state !== 'error';
}

function reset() {
  clearTimeout(timer);
  pending?.abort();
  if (image.src) URL.revokeObjectURL(image.src);
  image.removeAttribute('src');
  output = null;
  paper.hidden = true;
  $('message').hidden = false;
  $('position').textContent = '— / —';
  $('count').textContent = 'Preview';
  for (const id of buttons) $(id).disabled = true;
  return ++revision;
}

function drawGuides(s) {
  const guides = $('guides');
  guides.replaceChildren();
  for (let i = 0; i < s.count; i++) {
    const mark = document.createElement('i');
    mark.style.left = (s.left + (i % 3) * s.pitch) / s.width * 100 + '%';
    mark.style.top = (s.top + Math.floor(i / 3) * s.step) / s.height * 100 + '%';
    mark.style.width = s.label / s.width * 100 + '%';
    mark.style.height = s.step / s.height * 100 + '%';
    guides.append(mark);
  }
}

function show(number) {
  page = number;
  const { result, job, data } = output;
  if (image.src) URL.revokeObjectURL(image.src);
  image.src = URL.createObjectURL(new Blob([result.previews[page]], { type:'image/png' }));
  image.alt = 'Address sheet ' + (page + 1) + ' of ' + result.pages;
  paper.style.setProperty('--ratio', job.sheet.width / job.sheet.height);
  paper.hidden = false;
  $('message').hidden = true;
  const count = data.addresses.length * data.copies;
  $('desk').scrollTo(0, 0);
  $('count').textContent = count + (count === 1 ? ' label' : ' labels');
  $('position').textContent = (page + 1) + ' / ' + result.pages;
  $('prev').disabled = page <= 0;
  $('next').disabled = page + 1 >= result.pages;
}

function insert(field) {
  layout.setRangeText('{{' + field + '}}', layout.selectionStart, layout.selectionEnd, 'end');
  layout.focus();
  update();
}

function fieldList(fields, force) {
  const key = JSON.stringify(fields);
  if (signature === key && !force) return;
  signature = key;
  $('columns').replaceChildren(...fields.map(name => {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => insert(name);
    return button;
  }));
  layout.value = suggest(fields);
}

function renderOptions(job, signal, proof = false) {
  return {
    ...documentFor(job, proof), defaultStyles:false, maxPages:21,
    previewDpi: proof ? 0 : (job.pages.length > 6 ? 76 : 126),
    timeoutMs:100_000, signal,
  };
}

async function draw(token, data, job) {
  pending = new AbortController();
  try {
    const result = await renderer.renderPdf(renderOptions(job, pending.signal));
    if (token !== revision) return;
    if (result.pages !== job.pages.length || result.missingGlyphs || result.previews.length !== result.pages) {
      throw new Error('Unexpected PDF result');
    }
    output = { result, data, job };
    drawGuides(job.sheet);
    show(Math.min(page, result.pages - 1));
    for (const id of ['pdf','project','proof','zoom']) $(id).disabled = false;
    const skip = data.start - 1;
    const positions = skip ? `First ${skip} position${skip === 1 ? '' : 's'} left blank. ` : '';
    const columns = parse(source.value).fields;
    const used = new Set([...data.template.matchAll(/\{\{([^{}]*)\}\}/g)].map(m => m[1].trim()));
    const fields = used.size < columns.length ? 'Using ' + used.size + ' of ' + columns.length + ' columns. ' : '';
    notify(positions + fields + 'Print at 100%. Only the alignment PDF includes outlines.');
  } catch (e) {
    if (token !== revision) return;
    reset();
    notify(e.code === 'MISSING_GLYPHS' ? 'A character is missing from the bundled fonts. Check the addresses.' :
      'Could not render this sheet. Check your connection and try a smaller list.', 'error');
  }
}

function update(force = false) {
  const token = reset();
  const stock = $('stock').value;
  const slots = stocks[stock].rows * 3;
  $('start').max = $('copies').max = String(slots);
  $('dimensions').textContent = stock === 'letter' ? '3 × 10 · 2⅝ × 1 in labels' : '3 × 7 · 63.5 × 38.1 mm labels';
  try {
    if (!source.value.trim()) {
      $('columns').replaceChildren();
      $('sourceInfo').textContent = 'No rows';
      signature = '';
      layout.value = '';
      notify('Paste spreadsheet rows with their headings or open a file.');
      return;
    }
    $('sourceInfo').textContent = 'Check list';
    const table = parse(source.value);
    fieldList(table.fields, force);
    const count = table.rows.length;
    $('sourceInfo').textContent = (source.value === sample ? 'Sample · ' : '') + count + (count === 1 ? ' row' : ' rows');
    const data = {
      stock, template:layout.value, style:styles.find(b => b.getAttribute('aria-pressed') === 'true').dataset.style,
      start:$('start').valueAsNumber, copies:$('copies').valueAsNumber, x:$('x').valueAsNumber, y:$('y').valueAsNumber,
      addresses:merge(table, layout.value),
    };
    const job = plan(data);
    notify('Preparing your PDF on this device…', 'working');
    timer = setTimeout(() => draw(token, data, job), 235);
  } catch (e) {
    notify(e.message, 'error');
  }
}

function loadData(text, force = false) {
  fileRevision++;
  source.value = text;
  page = 0;
  update(force);
}
async function openFiles(files) {
  const id = ++fileRevision;
  reset();
  notify('Reading your file…', 'working');
  try {
    if (files.length !== 1 || files[0].size > maxBytes) throw new Error();
    const text = new TextDecoder('utf-8', { fatal:true }).decode(await files[0].arrayBuffer());
    if (id === fileRevision) loadData(text);
  } catch {
    if (id !== fileRevision) return;
    loadData('');
    notify('Choose one UTF-8 CSV or TSV file up to 1 MiB, or paste cells from a spreadsheet.', 'error');
  }
}

function download(bytes, name, type = 'application/pdf') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  link.download = name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

$('pdf').onclick = () => {
  if (output) download(output.result.pdf, 'mailing-labels.pdf');
};
$('proof').onclick = async () => {
  const current = output;
  if (!current) return;
  $('proof').disabled = true;
  pending = new AbortController();
  try {
    const result = await renderer.renderPdf(renderOptions(current.job, pending.signal, true));
    if (current !== output) return;
    if (result.pages !== 1 || result.missingGlyphs) throw new Error();
    download(result.pdf, 'alignment-sheet-1.pdf');
    notify('Print sheet 1 on plain paper at 100% and compare it with your stock.');
  } catch {
    if (current === output) notify('Could not make the alignment sheet. Try again.', 'error');
  } finally {
    if (current === output) $('proof').disabled = false;
  }
};
$('project').onclick = async () => {
  const current = output;
  if (!current) return;
  $('project').disabled = true;
  try {
    const encoder = new TextEncoder();
    const entries = Object.entries({ ...project, 'data.json':JSON.stringify(current.data,null,2)+'\n' })
      .map(([name,text]) => ({ name, bytes:encoder.encode(text) }));
    for (const name of ['fonts/DMSerifDisplay-Regular.ttf','fonts/Inter-Variable.ttf']) {
      const r = await fetch('./runtime/' + name);
      if (!r.ok) throw new Error();
      entries.push({ name, bytes:new Uint8Array(await r.arrayBuffer()) });
    }
    if (current !== output) return;
    download(storeZip(entries), 'mailing-labels.zip', 'application/zip');
    notify('Open README.md in the ZIP for Node.js and Typst commands.');
  } catch {
    if (current === output) notify('Could not load the project fonts. Check your connection and try again.', 'error');
  } finally {
    if (current === output) $('project').disabled = false;
  }
};

$('open').onclick = () => $('file').click();
$('file').onchange = e => { openFiles([...e.target.files]); e.target.value = ''; };
document.addEventListener('dragover', e => {
  if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); $('list').classList.add('drag'); }
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('list').classList.remove('drag'); });
document.addEventListener('drop', e => {
  $('list').classList.remove('drag');
  if (e.dataTransfer.files.length) { e.preventDefault(); openFiles([...e.dataTransfer.files]); }
});
$('auto').onclick = () => update(true);
$('prev').onclick = () => show(page - 1);
$('next').onclick = () => show(page + 1);
$('guidelines').onchange = e => { $('guides').hidden = !e.target.checked; };
$('zoom').onclick = () => {
  const on = $('desk').classList.toggle('zoomed');
  $('zoom').setAttribute('aria-pressed', String(on));
  $('zoom').setAttribute('aria-label', on ? 'Fit preview' : 'Enlarge preview');
  $('zoom').querySelector('use').setAttribute('href', on ? '#focus' : '#zoomin');
  $('desk').scrollTo(0, 0);
};
$('clear').onclick = () => { loadData(''); source.focus(); };
$('sample').onclick = () => { loadData(sample, true); };
source.oninput = () => { fileRevision++; page = 0; update(); };
source.addEventListener('paste', () => { if (sample && source.value === sample) source.select(); });
for (const id of ['layout','stock','start','copies','x','y']) $(id).oninput = () => update();
for (const button of styles) button.onclick = () => {
  for (const b of styles) b.setAttribute('aria-pressed', String(b === button));
  update();
};
$('version').textContent = 'Fullbleed ' + version + ' · Engine ' + engineVersion;
$('sample').disabled = true;
fetch('./example.csv').then(r => {
  if (!r.ok) throw new Error();
  return r.text();
}).then(text => {
  sample = text;
  $('sample').disabled = false;
  if (!fileRevision && !source.value) loadData(text);
}).catch(() => {
  if (!fileRevision) notify('Paste your addresses to begin. The sample did not load.', 'error');
});

// SPDX-License-Identifier: MIT
import { createRenderer, version } from './runtime/client.js';
import { storeZip } from '../zip-store.js';
import { plan, documentFor, checked } from './certificate.mjs';
import { loadRows, maxBytes, selectRows } from './recipients.mjs';
import { project } from './project.js';
import metrics from './metrics.mjs';

const $ = id => document.getElementById(id);
const renderer = createRenderer({ assetBaseUrl: new URL('./runtime/', import.meta.url) });
const encoder = new TextEncoder();
const content = ['issuer', 'award', 'subject', 'signer', 'role', 'date', 'paper'];
const output = ['pdf', 'zip', 'projectZip'];
let selected = 0;
let revision = 0;
let timer, preview, exporting, ready;
let columns = '';
$('version').textContent = `Fullbleed ${version}`;

function message(text, error = false) {
  $('state').classList.toggle('error', error);
  $('status').textContent = text;
}

function fail(e) {
  const error = e instanceof Error ? e.message : 'Check the input and try again.';
  $('empty').textContent = 'Your certificate will appear here.';
  $('projectHint').textContent = error;
  message(error, true);
}

function buttons() {
  const count = ready?.layout.people.length || 0;
  for (const key of output) $(key).disabled = !ready || !!exporting;
  $('person').disabled = count < 2;
  $('prev').disabled = !count || selected === 0;
  $('forward').disabled = !count || selected === count - 1;
  $('enlarge').disabled = $('zoom').disabled = !ready;
  $('cancel').hidden = !exporting;
}

function invalidate() {
  revision++;
  clearTimeout(timer);
  preview?.abort();
  exporting?.abort();
  ready = exporting = null;
  if ($('proof').src) URL.revokeObjectURL($('proof').src);
  $('proof').removeAttribute('src');
  $('proof').hidden = true;
  $('empty').hidden = false;
  $('empty').textContent = 'Rendering preview…';
  $('projectHint').textContent = 'Check the preview before downloading.';
  $('count').textContent = '';
  $('person').replaceChildren();
  buttons();
}

function rows() {
  const format = $('mode').value;
  const table = loadRows($('names').value, format, $('headings').checked);
  if (format === 'lines') return selectRows(table, 0, -1);
  const key = JSON.stringify(table.header);
  if (key !== columns) {
    columns = key;
    const items = () => table.header.map((s, i) => new Option(`${i + 1} · ${s.trim().slice(0,60) || 'Untitled'}`, String(i)));
    $('nameColumn').replaceChildren(...items());
    $('idColumn').replaceChildren(new Option('None', '-1'), ...items());
    const name = table.header.findIndex(s => /^(full[ _-]?)?name$|^recipient$/i.test(s.trim()));
    $('nameColumn').value = String(Math.max(0, name));
    $('idColumn').value = '-1';
  }
  return selectRows(table, Number($('nameColumn').value), Number($('idColumn').value));
}

function refresh(reset = false) {
  invalidate();
  if (reset) selected = 0;
  const table = $('mode').value === 'table';
  $('mapping').hidden = !table;
  $('hint').textContent = table ? 'Paste CSV or tab-separated rows' : 'One name per line';
  $('help').textContent = table ? 'Only selected values print' : 'Up to 100 names';
  const stamp = revision;
  message('Updating preview…');
  timer = setTimeout(async () => {
    try {
      const settings = Object.fromEntries(content.map(key => [key, $(key).value]));
      settings.art = document.querySelector('[data-art][aria-pressed=true]').dataset.art;
      settings.palette = document.querySelector('[data-color][aria-pressed=true]').dataset.color;
      const data = { settings, recipients: rows() };
      const layout = plan(data, metrics);
      const count = layout.people.length;
      selected = Math.min(selected, count - 1);
      $('person').replaceChildren(...layout.people.map((p,i) => new Option(p.name.text,String(i))));
      $('person').value = String(selected);
      $('count').textContent = `${selected + 1} of ${count}`;
      $('enlarge').classList.toggle('letter', settings.paper === 'Letter');
      preview = new AbortController();
      const result = checked(await renderer.renderPdf({
        ...documentFor(layout, selected), previewDpi: 125, signal: preview.signal,
      }), 1);
      if (stamp !== revision) return;
      if (!result.previews[0]) throw new Error('Preview is unavailable. Reload and try again.');
      $('proof').src = URL.createObjectURL(new Blob([result.previews[0]], { type:'image/png' }));
      await $('proof').decode();
      if (stamp !== revision) return;
      $('proof').alt = `Certificate of ${layout.award} for ${layout.people[selected].name.text}`;
      $('empty').hidden = true;
      $('proof').hidden = false;
      ready = { data, layout, stamp };
      const total = `${count} certificate${count === 1 ? '' : 's'}`;
      $('projectHint').textContent = `${total} · ${settings.paper} · ${settings.art}`;
      message(`${total} ready · ${settings.paper} landscape`);
      buttons();
    } catch (e) {
      if (stamp === revision) fail(e);
    }
  }, 220);
}

function download(bytes, name, type = 'application/zip') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function generate(separate) {
  if (!ready || exporting) return;
  const { layout, stamp } = ready;
  const count = layout.people.length;
  const controller = new AbortController();
  exporting = controller;
  buttons();
  try {
    const files = [];
    for (let i = 0; i < (separate ? count : 1); i++) {
      message(separate ? `Preparing file ${i + 1} of ${count}…` : 'Building the PDF…');
      const result = checked(await renderer.renderPdf({
        ...documentFor(layout, separate ? i : undefined), signal: controller.signal,
      }), separate ? 1 : count);
      if (stamp !== revision || controller.signal.aborted) return;
      files.push({ name:layout.people[i].filename, bytes:result.pdf });
    }
    if (separate) download(storeZip(files), 'certificates.zip');
    else download(files[0].bytes, 'certificates.pdf', 'application/pdf');
    message(separate ? 'Individual certificates exported.' : 'Combined PDF exported.');
  } catch (e) {
    if (stamp === revision && !controller.signal.aborted) message(e.message || 'Export failed.', true);
  } finally {
    if (controller === exporting) {
      exporting = null;
      buttons();
    }
  }
}

for (const key of content) $(key).addEventListener('input', () => refresh());
for (const id of ['names','headings','nameColumn','idColumn','mode']) {
  $(id).addEventListener('input', () => refresh(true));
}
for (const attribute of ['data-art','data-color']) {
  const group = document.querySelectorAll(`[${attribute}]`);
  for (const choice of group) choice.onclick = () => {
    for (const item of group) item.setAttribute('aria-pressed', String(choice === item));
    refresh();
  };
}
$('person').onchange = () => { selected = Number($('person').value); refresh(); };
$('prev').onclick = () => { selected--; refresh(); };
$('forward').onclick = () => { selected++; refresh(); };
$('pdf').onclick = () => generate(false);
$('zip').onclick = () => generate(true);
$('cancel').onclick = () => {
  exporting?.abort();
  exporting = null;
  buttons();
  message('Export cancelled.');
};
$('enlarge').onclick = $('zoom').onclick = () => {
  if (!ready) return;
  $('largeProof').src = $('proof').src;
  $('largeProof').alt = $('proof').alt;
  $('large').showModal();
};
$('closeLarge').onclick = () => $('large').close();
$('codeOpen').onclick = () => $('project').showModal();
$('closeProject').onclick = () => $('project').close();
$('projectZip').onclick = () => {
  if (!ready || exporting) return;
  const sources = { ...project, 'certificates.json': JSON.stringify(ready.data, null, 2) + '\n' };
  const files = Object.entries(sources).map(([name,text]) => ({
    name: 'certificates/' + name, bytes: encoder.encode(text),
  }));
  download(storeZip(files), 'fullbleed-certificates.zip');
  $('project').close();
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  if (!file) return;
  $('file').value = '';
  invalidate();
  const stamp = revision;
  try {
    if (file.size > maxBytes) throw new Error('Use a file up to 256 KiB.');
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw new Error('Save a spreadsheet as CSV or TSV first.');
    let text;
    try { text = new TextDecoder('utf-8', { fatal:true }).decode(await file.arrayBuffer()); }
    catch { throw new Error('Choose a readable UTF-8 file.'); }
    if (stamp !== revision) return;
    $('names').value = text;
    $('mode').value = /\.txt$/i.test(file.name) ? 'lines' : 'table';
    $('headings').checked = true;
    columns = '';
    refresh(true);
  } catch (e) {
    if (stamp === revision) fail(e);
  }
};
refresh(true);

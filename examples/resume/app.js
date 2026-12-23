// SPDX-License-Identifier: MIT
import { createRenderer, version, engineVersion } from './runtime/client.js';
import { storeZip } from '../zip-store.js';
import { byteLimit, parse, render, renderOptions, ResumeError } from './theme.mjs';
import { populate } from './fields.mjs';
import { sample, files } from './project.js';

const $ = id => document.getElementById(id);
const design = [...document.querySelectorAll('[data-theme]')];
const renderer = createRenderer({ assetBaseUrl:new URL('./runtime/', import.meta.url) });
const pretty = value => JSON.stringify(value, null, 2) + '\n';
const active = (button, on) => button.setAttribute('aria-pressed', String(on));
const source = $('source');
const available = ['pdf','html','project','zip','enlarge'];
let theme = 'atelier', editingJson = false, dirty = false, revision = 0;
let doc, pending, timer, current, imageUrl, pageNumber = 0;

function present(message) {
  $('alert').hidden = !message;
  $('alert').textContent = message;
}
function notice(message, retry = false) {
  $('description').textContent = message;
  $('empty').hidden = false;
  $('retry').hidden = !retry;
}
function clearPage() {
  $('page').hidden = true;
  $('page').removeAttribute('src');
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;
}
function showPage(n) {
  if (!current) return;
  const { pages, previews } = current.result;
  pageNumber = Math.max(0, Math.min(n, pages-1));
  clearPage();
  imageUrl = URL.createObjectURL(new Blob([previews[pageNumber]], { type:'image/png' }));
  $('page').alt = 'Résumé preview, page ' + (pageNumber + 1) + ' of ' + pages;
  $('page').src = imageUrl;
  $('prev').disabled = pageNumber === 0;
  $('page').hidden = false;
  $('next').disabled = pageNumber === pages - 1;
  $('count').textContent = (pageNumber + 1) + ' / ' + pages;
  $('empty').hidden = true;
  $('desk').scrollTo(0, 0);
}

function replacePreview() {
  clearTimeout(timer);
  pending?.abort();
  current = null;
  for (const id of [...available,'prev','next']) $(id).disabled = true;
  $('json').disabled = true;
  $('count').textContent = '– / –';
  $('status').textContent = 'Updating…';
  clearPage();
  notice('Updating the PDF…');
  present('');
  return ++revision;
}

function settings() { return { theme, paper:$('paper').value }; }

async function draw(token, data, options, job) {
  const controller = new AbortController();
  pending = controller;
  try {
    const result = await renderer.renderPdf({ ...job, previewDpi:116, signal:controller.signal });
    if (token !== revision) return;
    if (result.previews.length !== result.pages || result.missingGlyphs) throw new Error('Incomplete');
    current = { data, options, result };
    $('status').textContent = options.paper + ' PDF';
    for (const id of available) $(id).disabled = false;
    showPage(pageNumber);
  } catch (error) {
    if (token !== revision) return;
    const why = {
      PAGE_LIMIT:'Shorten the résumé to 12 pages or fewer.',
      MISSING_GLYPHS:'A character is missing from the bundled fonts. Edit the text or save your JSON and add a font locally.',
      TIMEOUT:'Rendering took too long. Try a shorter résumé.',
    }[error.code] || 'Could not generate this PDF. Check your connection or try a shorter résumé.';
    present(why);
    $('status').textContent = 'Check résumé';
    notice(why, true);
  } finally {
    if (pending === controller) pending = null;
  }
}

function update(delay = 420) {
  const token = replacePreview();
  try {
    const data = dataFrom(editingJson ? source.value : JSON.stringify(doc), false);
    const options = settings();
    const job = renderOptions(data, options);
    $('json').disabled = false;
    timer = setTimeout(() => draw(token, data, options, job), delay);
  } catch (e) {
    const message = e instanceof ResumeError ? e.message : 'Check your JSON and shorten deeply nested fields.';
    $('status').textContent = 'Check input';
    present(message);
    notice(message);
  }
}
function change() { dirty = true; update(); }
function mode(raw) {
  editingJson = raw;
  active($('fields'), !raw);
  active($('code'), raw);
  $('form').hidden = raw;
  $('raw').hidden = !raw;
}
function load(data, edited = false) {
  doc = data;
  dirty = edited;
  pageNumber = 0;
  populate($('form'), doc, change);
  mode(false);
  source.value = '';
  update(0);
}
function replaceOK() {
  return !dirty || confirm('Replace your current résumé? Save a JSON copy first if you need these edits.');
}
function dataFrom(source, validate = true) {
  const data = parse(source);
  if (validate) renderOptions(data, settings());
  if (new TextEncoder().encode(pretty(data)).length > byteLimit) {
    throw new ResumeError('Choose a résumé up to 128 KiB after JSON formatting.');
  }
  return data;
}
$('code').onclick = () => {
  if (editingJson) return;
  source.value = pretty(doc);
  mode(true);
  source.focus();
};
$('fields').onclick = () => {
  if (!editingJson) return;
  try {
    doc = dataFrom(source.value);
    populate($('form'), doc, change);
    mode(false);
    update(0);
  } catch (error) {
    present(error instanceof ResumeError ? error.message : 'Check your JSON before switching to Fields.');
  }
};
source.oninput = change;
$('format').onclick = () => {
  try { source.value = pretty(dataFrom(source.value)); update(0); }
  catch (error) { present(error instanceof ResumeError ? error.message : 'Check your JSON before formatting.'); }
};
$('blank').onclick = () => {
  if (!replaceOK()) return;
  load({ basics:{} });
  $('form').querySelector('input').focus();
};
$('example').onclick = () => { if (replaceOK()) load(structuredClone(sample)); };
$('open').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const token = revision;
  try {
    if (file.size > byteLimit) throw new ResumeError('Choose a JSON file up to 128 KiB.');
    const value = new TextDecoder('utf-8', { fatal:true }).decode(await file.arrayBuffer());
    const data = dataFrom(value);
    if (token !== revision || !replaceOK()) return;
    load(data, true);
    $('edit').click();
  } catch (error) {
    if (token === revision) present('File not opened. ' + (error instanceof ResumeError ? error.message : 'Use UTF-8 JSON.'));
  }
};
for (const button of design) button.onclick = () => {
  theme = button.dataset.theme;
  design.forEach(b => active(b, b === button));
  update(0);
};
$('paper').onchange = () => update(0);
$('prev').onclick = () => showPage(pageNumber-1);
$('next').onclick = () => showPage(pageNumber+1);
$('retry').onclick = () => update(0);
$('enlarge').onclick = () => {
  const zoom = $('desk').classList.toggle('large');
  active($('enlarge'), zoom);
  $('sizeIcon').setAttribute('href', zoom ? '#fit' : '#zoom');
  $('enlarge').setAttribute('aria-label', zoom ? 'Fit page' : 'Enlarge preview');
};
for (const id of ['preview','edit']) $(id).onclick = () => {
  document.body.classList.toggle('view', id === 'preview');
  active($('preview'), id === 'preview');
  active($('edit'), id === 'edit');
};
document.addEventListener('click', event => {
  if (!$('exports').contains(event.target)) $('exports').open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('exports').open) {
    $('exports').open = false;
    $('exports').querySelector('summary').focus();
  }
});

function save(bytes, filename, type) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('exports').open = false;
}
$('pdf').onclick = () => { if (current) save(current.result.pdf, 'resume.pdf', 'application/pdf'); };
$('json').onclick = () => save(pretty(editingJson ? parse(source.value) : doc), 'resume.json', 'application/json');
$('html').onclick = () => { if (current) save(render(current.data, current.options), 'resume.html', 'text/html'); };
$('project').onclick = $('zip').onclick = () => {
  if (!current) return;
  const project = { ...files, 'resume.json':pretty(current.data), 'settings.json':pretty(current.options) };
  const enc = new TextEncoder();
  const entries = Object.entries(project).map(([name, value]) => ({ name, bytes:enc.encode(value) }));
  save(storeZip(entries), 'resume-project.zip', 'application/zip');
};
$('version').textContent = 'Fullbleed ' + version + ' · Engine ' + engineVersion;
load(structuredClone(sample));

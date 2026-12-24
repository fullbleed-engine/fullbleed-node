// SPDX-License-Identifier: MIT
import { createRenderer, version } from './runtime/client.js';
import { githubNotebook, loadNotebook } from '../github.mjs';
import { storeZip } from '../zip-store.js';
import { limit } from './notebook.mjs';
import { project } from './project.js';
import { sharedFile, share } from './links.mjs';

const $ = id => document.getElementById(id);
const encode = value => new TextEncoder().encode(value);
const renderer = createRenderer({ assetBaseUrl: new URL('./runtime/', import.meta.url) });
const sample = { name: 'harbor.ipynb', bytes: encode(project['harbor.ipynb']) };
let book, work, result, index = 0, timer;

function status(message, failure = false) {
  $('state').textContent = message;
  $('state').classList.toggle('error', failure);
}

function buttons() {
  for (const key of ['pdf', 'project', 'large', 'jump']) $(key).disabled = !result;
  $('prev').disabled = !result || !index;
  $('next').disabled = !result || index >= result.pages - 1;
  $('share').hidden = !result || !book?.file;
}

function clearPreview() {
  if ($('zoomed').open) $('zoomed').close();
  $('big').removeAttribute('src');
  if ($('proof').src) URL.revokeObjectURL($('proof').src);
  $('proof').removeAttribute('src');
  $('sheet').hidden = true;
}

function reset(message) {
  clearTimeout(timer);
  work?.abort();
  work = new AbortController();
  result = undefined;
  index = 0;
  clearPreview();
  $('blank').hidden = false;
  $('blank').textContent = message;
  $('pages').textContent = '– / –';
  $('copy').hidden = $('notice').hidden = true;
  $('notice').replaceChildren();
  buttons();
  status(message);
  return work.signal;
}

function fail(error) {
  reset('Check the notebook and print settings.');
  status(error.message, true);
}

function page(number) {
  clearPreview();
  index = number;
  $('pages').textContent = `${index + 1} / ${result.pages}`;
  $('proof').src = URL.createObjectURL(new Blob([result.previews[index]], { type: 'image/png' }));
  $('proof').alt = `${book.name} · Page ${index + 1} of ${result.pages}`;
  $('blank').hidden = true;
  $('sheet').hidden = false;
  buttons();
}

// Parsing rich outputs runs off the UI thread with its own deadline.
function prepare(bytes, settings, signal) {
  return new Promise((resolve, reject) => {
    const parser = new Worker('./worker.js', { type: 'module' });
    const timeout = setTimeout(() => end(null, 'Parsing timed out. Select fewer cells.'), 10000);
    const abort = () => end(null, 'Cancelled.');
    function end(output, error) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      parser.terminate();
      if (error) reject(new Error(error));
      else resolve(output);
    }
    signal.addEventListener('abort', abort, { once: true });
    parser.onmessage = ({ data }) => end(data.output, data.error);
    parser.onerror = () => end(null, 'Could not start the notebook reader. Reload and try again.');
    parser.postMessage({ bytes, settings });
  });
}

function render() {
  if (!book) return;
  const signal = reset('Preparing pages…');
  timer = setTimeout(async () => {
    const settings = { mode: $('mode').value, paper: $('paper').value, range: $('range').value.trim().replace(/\s+/g, ' ') };
    try {
      const { job, summary, notices } = await prepare(book.bytes, settings, signal);
      if (signal.aborted) return;
      const css = project['print.css'].replace('PAPER_SIZE', settings.paper);
      const pdf = await renderer.renderPdf({ ...job, css, previewDpi: 108, signal });
      if (signal.aborted) return;
      if (!pdf.pages || pdf.pages !== pdf.previews.length) throw new Error('Could not preview every page.');
      result = { ...pdf, settings };
      $('cellCount').textContent = '· ' + summary.count + ' total';
      $('partial').textContent = summary.count < 4 ? '1' : '1,3-4';
      page(0);
      const count = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
      status([count(summary.selected, 'cell') + ' selected', count(summary.inputs, 'input'),
        count(summary.results, 'output'), count(pdf.pages, 'page')].join(' · '));
      $('notice').hidden = !notices.length;
      for (const notice of notices) {
        const item = document.createElement('li');
        item.textContent = notice;
        $('notice').append(item);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error.code === 'PAGE_LIMIT') fail(new Error('More than 40 pages. Choose a smaller cell range.'));
      else fail(error);
    }
  }, 210);
}

function picker(show) {
  $('picker').hidden = !show;
  $('public').setAttribute('aria-expanded', String(show));
}

function begin(name, preserveRange = false) {
  book = undefined;
  $('name').textContent = name;
  $('cellCount').textContent = '';
  $('reset').hidden = false;
  $('sample').hidden = true;
  if (!preserveRange) $('range').value = '';
  if (location.hash) history.replaceState(null, '', location.pathname);
  return reset('Reading notebook…');
}

function use(next) {
  book = next;
  $('sample').hidden = next !== sample;
  $('reset').hidden = next === sample;
  picker(false);
  $('name').textContent = next.name;
  render();
}

async function local(files) {
  const file = files[0];
  const signal = begin('Local notebook');
  try {
    if (files.length !== 1 || !/\.ipynb$/i.test(file.name)) throw new Error('Choose one .ipynb file.');
    if (file.size > limit) throw new Error('Choose a notebook up to 8 MiB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!signal.aborted) use({ bytes, name: file.name });
  } catch (e) { if (!signal.aborted) fail(e); }
}

async function remote() {
  const signal = begin('GitHub notebook', true);
  try {
    const file = githubNotebook($('repo').value);
    const bytes = await loadNotebook(file, signal, limit);
    if (!signal.aborted) use({ bytes, name: file.name, file });
  } catch (error) { if (!signal.aborted) fail(error); }
}

function download(bytes, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function initial() {
  begin('harbor.ipynb');
  use(sample);
}

function start() {
  if (!location.hash.startsWith('#github=')) return initial();
  book = undefined;
  reset('Check the public link and choose Load from GitHub.');
  $('reset').hidden = false;
  $('sample').hidden = true;
  $('name').textContent = 'GitHub notebook';
  $('cellCount').textContent = '';
  picker(true);
  try {
    const incoming = sharedFile(location.hash, githubNotebook);
    $('repo').value = incoming.file.url;
    $('origin').textContent = incoming.file.label + ' · Load only if you trust this notebook.';
    for (const k of ['mode', 'paper', 'range']) $(k).value = incoming[k];
  } catch (e) { $('repo').value = ''; fail(e); }
}

$('public').onclick = () => {
  picker($('picker').hidden);
  if (!$('picker').hidden) $('repo').focus();
};
$('repo').oninput = () => {
  $('origin').textContent = 'Opening a file sends its public path to GitHub. Check the link first.';
  if (!book) reset('Check the public link and choose Load from GitHub.');
};
$('repo').onkeydown = event => { if (event.key === 'Enter') remote(); };
$('fetch').onclick = remote;
$('choose').onclick = () => $('fileInput').click();
$('fileInput').onchange = event => {
  if (event.target.files.length) local(event.target.files);
  event.target.value = '';
};
window.ondragover = event => {
  event.preventDefault();
  $('drop').classList.add('active');
};
window.ondragleave = () => $('drop').classList.remove('active');
window.ondrop = event => {
  event.preventDefault();
  $('drop').classList.remove('active');
  if (event.dataTransfer.files.length) local(event.dataTransfer.files);
};
$('reset').onclick = () => { $('mode').value = 'report'; initial(); };
for (const key of ['paper', 'mode', 'range']) $(key).oninput = render;
$('partial').onclick = () => { $('range').value = $('partial').textContent; render(); };
$('jump').onclick = () => $('sheet').focus();
$('prev').onclick = () => page(index - 1);
$('next').onclick = () => page(index + 1);
$('sheet').onclick = $('large').onclick = () => {
  $('big').src = $('proof').src;
  $('big').alt = $('proof').alt;
  $('zoomed').showModal();
};
$('close').onclick = () => $('zoomed').close();
$('pdf').onclick = () => {
  const name = book.name.slice(0, -6).replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 75) || 'notebook';
  download(result.pdf, name + '-' + result.settings.mode + '.pdf', 'application/pdf');
};
$('project').onclick = () => {
  const source = { ...project, 'settings.json': JSON.stringify(result.settings, null, 2) + '\n' };
  const files = Object.entries(source).map(([name, body]) => ({ name, bytes: encode(body) }));
  download(storeZip(files), 'fullbleed-notebook.zip', 'application/zip');
};
for (const key of ['link', 'badge']) $(key).onclick = async () => {
  const value = share(location.href, book.file, result.settings)[key];
  const stamp = result;
  try {
    await navigator.clipboard.writeText(value);
    if (result === stamp) status(key === 'link' ? 'Public print link copied.' : 'Markdown badge copied.');
  } catch {
    if (result !== stamp) return;
    $('copy').hidden = false;
    $('copy').value = value;
    $('copy').select();
    status('Copy the selected text.');
  }
};
$('version').textContent = 'Fullbleed ' + version;
window.addEventListener('hashchange', start);
start();

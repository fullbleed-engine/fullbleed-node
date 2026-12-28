// SPDX-License-Identifier: MIT
import { createRenderer, version, engineVersion } from './fullbleed/client.js';
import { storeZip } from './zip-store.js';
import project, { diagrams as diagramProject, diagramSample, math as mathProject } from './project.js';
import { example, fromHash, githubFile, loadMarkdown, printLinks } from './github.mjs';
import { sample, overrides, stylesheet } from './print.js';

const $ = id => document.getElementById(id);
const md = $('markdown'), custom = $('custom'), theme = $('theme'), paper = $('paper');
const diagrams = $('diagrams'), math = $('typeset');
for (const item of document.querySelectorAll('[data-math]')) item.hidden = !mathProject;
for (const item of document.querySelectorAll('[data-diagrams]')) item.hidden = !diagramProject;
const encoder = new TextEncoder();
const KiB = 1024, MiB = 1024 * KiB;
const pictures = [];
let font, output, controller, timer, renderer;
let revision = 0, page = 0, filename = 'estuary.md', dirty = false;
let activeFile = 0;
const renderCSS = () => stylesheet(theme.value, paper.value, font?.name, custom.value, Boolean(imported?.section));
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

function parse(source, signal, outline = false) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parse.js', import.meta.url), { type: 'module' });
    const abort = () => done(null, 'Cancelled.');
    const draw = !outline && diagrams.checked, typeset = !outline && math.checked;
    const timeout = setTimeout(() => done(null, 'Parsing took too long. Try a shorter document.'), draw || typeset ? 20_000 : 5000);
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
    worker.postMessage({ source, outline, diagrams: draw, math: typeset, pictures: pictures.map(({ name, path }) => ({ name, path })) });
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
      MISSING_GLYPHS: 'Some characters are missing. Attach a body font with the needed glyphs, edit the text or select a shorter section.',
      ENGINE_LOAD_FAILED: 'The engine could not load. Check your connection and retry.',
      TIMEOUT: 'Rendering timed out. Try a smaller image or a shorter document.',
      PAGE_LIMIT: imported?.sections.length ? 'This file exceeds 20 pages. Pick a section above to print it.' : 'This file exceeds the 20-page limit. Try a smaller section.',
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

function replaceSource(text, name, modified, shared, draw = shared?.diagrams, typeset = shared?.math) {
  if (dirty && !confirm('Replace your edits, images, and font? Save a copy first if you need them.')) return;
  activeFile++;
  md.value = text;
  custom.value = overrides;
  filename = name;
  pictures.length = 0;
  setFont(null);
  theme.value = shared?.theme ?? 'field';
  paper.value = shared?.paper ?? 'A4';
  diagrams.checked = Boolean(diagramProject && draw);
  math.checked = Boolean(mathProject && typeset);
  showRepository(shared);
  page = 0;
  dirty = modified;
  selectPanel(false);
  screen(!shared);
  md.scrollTop = 0;
  md.setSelectionRange(0, 0);
  schedule(0, false);
  return true;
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

async function exportProject() {
  if (!output) return;
  const current = output;
  let converter;
  if (math.checked) {
    // Verify the executable included in the ZIP against this build. The
    // user may edit or switch files while the browser reads the module.
    $('export').disabled = true;
    try {
      const response = await fetch(new URL('./math.mjs', import.meta.url), {
        integrity: mathProject.integrity, redirect: 'error', credentials: 'omit',
      });
      if (!response.ok) throw new Error();
      converter = new Uint8Array(await response.arrayBuffer());
    } catch {
      if (current === output) notice('Could not verify the math converter. Check your connection and retry.');
      return;
    } finally {
      if (current === output) $('export').disabled = false;
    }
    if (current !== output) return;
  }
  const assets = pictures.filter(p => output.used.includes(p.path));
  const metadata = { pictures: assets.map(({ name, path }) => ({ name, path })), font: font?.name ?? null };
  if (diagrams.checked) metadata.diagrams = true;
  if (converter) metadata.math = true;
  const text = { ...project, ...(diagrams.checked ? diagramProject : {}),
    'document.md': md.value, 'print.css': renderCSS(),
    'assets.json': JSON.stringify(metadata, null, 2) + '\n' };
  if (converter) text['START.md'] += '\n' + mathProject.start;
  const entries = Object.entries(text).map(([name, value]) => ({ name, bytes: encoder.encode(value) }));
  if (converter) entries.push({ name: 'math.mjs', bytes: converter });
  for (const p of assets) entries.push({ name: p.path, bytes: p.bytes });
  if (font) entries.push({ name: font.name, bytes: font.data });
  save(storeZip(entries), 'application/zip', fileBase() + '-project.zip');
  notice('Open START.md inside the ZIP for Node.js commands. Check included content and fonts before sharing.', 'ok');
}

for (const [id, target] of [['open-file','file'],['add-font','font-file'],['add-image','image-file']]) {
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
function loadMath() {
  if (mathProject && replaceSource(mathProject.sample, 'pendulum.md', false, undefined, false, true)) {
    screen(false);
    window.scrollTo(0, 0);
  }
}
$('math-sample').onclick = loadMath;
$('math-link').onclick = event => {
  if (location.hash === '#math') {
    event.preventDefault();
    loadMath();
  }
};
function loadDiagram() {
  if (diagramProject && replaceSource(diagramSample, 'dispatch.md', false, undefined, true)) {
    screen(false);
    window.scrollTo(0, 0);
  }
}
$('diagram-sample').onclick = loadDiagram;
$('diagram-link').onclick = event => {
  if (location.hash === '#mermaid') {
    event.preventDefault();
    loadDiagram();
  }
};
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
theme.onchange = paper.onchange = math.onchange = diagrams.onchange = () => { shareStatus(); schedule(0); };
window.addEventListener('beforeunload', event => {
  if (dirty) { event.preventDefault(); event.returnValue = true; }
});
const dialog = $('github-dialog'), source = $('github-source'), result = $('github-result');
const shareHint = $('share-status').textContent;
let imported, request, preset;

function shareStatus(message = shareHint) {
  $('share-status').textContent = message;
  $('manual-copy').hidden = true;
  $('manual-copy').value = '';
}

const section = $('section');
function showRepository(shared) {
  const file = shared?.file;
  if (shared?.sections !== imported?.sections) {
    const options = [new Option('Whole file', '')];
    for (const item of shared?.sections ?? []) {
      options.push(new Option('· '.repeat(item.depth - 1) + item.title, item.id));
    }
    section.replaceChildren(...options);
  }
  section.value = shared?.section ?? '';
  $('section-choice').hidden = !shared?.sections.length;
  imported = shared;
  shareStatus();
  $('repository').hidden = !file;
  const anchor = $('repo-file');
  anchor.textContent = file?.label ?? '';
  if (file) anchor.href = anchor.title = file.url;
  else { anchor.removeAttribute('href'); anchor.removeAttribute('title'); }
}

function selectImport(document) {
  const { lines, sections, section, file } = document;
  const range = sections.find(item => item.id === section);
  if (section && !range) throw new Error('This section is no longer available. Check the file link or choose Open file again for the whole document.');
  const selected = range ? lines.slice(range.start, range.end) : lines;
  return replaceSource(selected.join('\n'), file.name, false, document);
}

section.onchange = () => {
  const next = { ...imported, theme: theme.value, paper: paper.value, diagrams: diagrams.checked, math: math.checked, section: section.value };
  if (!selectImport(next)) section.value = imported.section ?? '';
};

async function copyPrintLink(kind) {
  if (!imported) return;
  const value = printLinks(location.href, imported.file, theme.value, paper.value, imported.section, diagrams.checked, math.checked)[kind];
  const file = imported;
  try {
    await navigator.clipboard.writeText(value);
    if (file === imported) shareStatus(kind === 'link'
      ? 'Copied a link to the original file and print settings. Local edits stay here.'
      : 'Badge copied. Paste it into a README to open the original file with these print settings.');
  } catch {
    if (file !== imported) return;
    shareStatus('Copy the selected text to share the original file and print settings.');
    const field = $('manual-copy');
    field.value = value;
    field.hidden = false;
    field.select();
  }
}
$('copy-link').onclick = () => copyPrintLink('link');
$('copy-badge').onclick = () => copyPrintLink('badge');

function githubMessage(message, error = false) {
  result.textContent = message;
  result.toggleAttribute('data-error', error);
}

function describeSource() {
  if (!source.value.trim()) return githubMessage('');
  try {
    const file = githubFile(source.value);
    const heading = preset?.section ? ' · Section ' + preset.section : '';
    githubMessage(file.label + heading + (diagramProject && preset?.diagrams ? ' · Mermaid enabled' : '')
      + (mathProject && preset?.math ? ' · TeX enabled' : ''));
  }
  catch (error) { githubMessage(error.message, true); }
}

function fetching(job) {
  request = job;
  $('github-fetch').disabled = $('github-example').disabled = source.readOnly = Boolean(job);
  $('github-fetch').textContent = job ? 'Opening…' : 'Open file';
}

function cancelRequest() {
  request?.abort();
  fetching(null);
}

function openDialog(shared) {
  cancelRequest();
  preset = shared;
  source.value = shared?.file.url ?? '';
  describeSource();
  if (!dialog.open) dialog.showModal();
  if (shared) {
    $('github-fetch').focus();
    source.scrollLeft = 0;
  } else source.focus();
}
$('open-github').onclick = () => openDialog();
$('github-cancel').onclick = () => dialog.close();
dialog.addEventListener('close', cancelRequest);
source.oninput = () => { preset = undefined; describeSource(); };
$('github-example').onclick = () => {
  source.value = githubFile(example).url;
  source.oninput();
  $('github-fetch').focus();
};

$('github-form').onsubmit = async event => {
  event.preventDefault();
  if (request) return;
  let file;
  try { file = githubFile(source.value); }
  catch (error) { return githubMessage(error.message, true); }
  const job = new AbortController();
  const opening = revision;
  const id = ++activeFile;
  fetching(job);
  githubMessage('Requesting ' + file.label + '…');
  const limit = setTimeout(() => job.abort(), 15_000);
  try {
    const text = (await loadMarkdown(file, job.signal)).replace(/\r\n?/g, '\n');
    if (request !== job || !dialog.open) return;
    if (job.signal.aborted) throw new Error('Timeout');
    clearTimeout(limit);
    const sections = await parse(text, job.signal, true);
    if (request !== job || !dialog.open || job.signal.aborted) return;
    if (opening !== revision || id !== activeFile) {
      return githubMessage('The document changed. Try again when you are ready.', true);
    }
    const settings = preset?.file.handle === file.handle ? preset : { file };
    preset = undefined;
    if (selectImport({ ...settings, sections, lines: text.split('\n') })) {
      dialog.close();
      $('workspace').scrollIntoView({ block: 'nearest' });
    } else describeSource();
  } catch (error) {
    if (request !== job || !dialog.open) return;
    githubMessage(job.signal.aborted ? 'GitHub took too long. Try again or open a local copy.'
      : error instanceof TypeError ? 'Could not reach GitHub. Check your connection or open a local copy.'
      : error.message, true);
  } finally {
    clearTimeout(limit);
    if (request === job) fetching(null);
  }
};

function followPrintLink() {
  if (location.hash === '#mermaid') return loadDiagram();
  if (location.hash === '#math') return loadMath();
  if (!location.hash.startsWith('#github=')) return;
  const hash = location.hash;
  history.replaceState(null, '', location.pathname + location.search);
  try { openDialog(fromHash(hash)); }
  catch { openDialog(); githubMessage('Check this print link or enter a public GitHub URL.', true); }
}
window.addEventListener('hashchange', followPrintLink);

$('version').textContent = version + ' · Engine ' + engineVersion;
if (!(diagramProject && location.hash === '#mermaid') && !(mathProject && location.hash === '#math')) {
  replaceSource(sample, filename, false);
}
followPrintLink();

// SPDX-License-Identifier: MIT
import { checkFile, fraction, maxPages, sizeLabel } from './compare.js';
import { createRenderer } from './fullbleed/client.js';
import { canvas, open, scaled } from './reader.js';
import { inspect, pagePairs, preview, release } from './raster.js';
import { pageLabel } from './pairing.js';
import { report, review, summary } from './report.js';
import { estimate, css } from './estimate.js';

const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', import.meta.url) });
const render = options => renderer.renderPdf({ timeoutMs: 60000, ...options });

const id = name => document.getElementById(name);
const slots = [...document.querySelectorAll('.slot')];
const modes = [...document.querySelectorAll('[data-mode]')];
const controls = [...document.querySelectorAll('.pick, #example, #insert, #pairing, #tolerance, #edit')];
let files = [null, null];
let docs = [];
let results = [];
let view, work, generated;
let example = false;
let insert = false;
let mode = 'changes';
const previews = new Map();

function notice(text = '', target = 'error') {
  id(target).textContent = text;
  id(target).hidden = !text;
}

function clearResults() {
  for (const doc of docs) doc.close();
  docs = [];
  release(view);
  view = null;
  results = [];
  previews.clear();
  id('pages').replaceChildren();
  id('paper').replaceChildren();
  id('before').replaceChildren();
  id('after').replaceChildren();
  id('detail').hidden = true;
  id('workspace').hidden = true;
  id('empty').hidden = false;
  id('json').disabled = id('report').disabled = true;
}

function cards() {
  id('sample').hidden = !example;
  id('save').hidden = !generated;
  slots.forEach((slot, i) => {
    const file = files[i];
    slot.querySelector('p').textContent = file?.name || 'Drop a PDF here';
    slot.querySelector('.pick').textContent = file ? 'Replace' : 'Choose PDF';
    const count = docs[i]?.count;
    slot.querySelector('span').textContent = count ? ` · ${count} page${count === 1 ? '' : 's'}` : '';
  });
}

function refresh() {
  for (const control of [...controls, ...id('pages').querySelectorAll('button')]) control.disabled = Boolean(work);
  id('report').disabled = id('json').disabled = Boolean(work) || !results.length;
  cards();
  if (work) return;
  let message = 'Choose two PDFs to compare';
  if (files[0]) message = 'Choose a revision or edit HTML';
  if (files[1]) message = 'Choose an original PDF';
  if (files.every(Boolean) || (id('error').textContent && files.some(Boolean))) {
    message = 'Check the selected files';
  }
  if (results.length) {
    message = summary(results);
  }
  id('message').textContent = message;
}

// Serialize mutations. Clear is always available, even while decoding a page.
async function run(task, errorId = 'error') {
  if (work) return;
  work = new AbortController();
  const { signal } = work;
  notice();
  notice('', 'editError');
  refresh();
  try {
    await task(signal);
  } catch (error) {
    if (!signal.aborted) notice(error.message || 'Unable to read these documents.', errorId);
  } finally {
    if (!signal.aborted) {
      work = null;
      refresh();
    }
  }
}

function zoom() {
  const width = id('zoom').value;
  id('paper').style.width = width * 100 + '%';
  id('paper').style.maxWidth = mode === 'side' ? 'none' : 800 * width + 'px';
}
let focus = 0;
function detail(index, mark = false) {
  const { areas, width, height } = view.result;
  id('detail').hidden = mode !== 'changes' || !areas.length || !view.result.original || !view.result.revision;
  if (id('detail').hidden) return;
  focus = (index + areas.length) % areas.length;
  id('position').textContent = `Area ${focus + 1} of ${areas.length}`;
  id('prev').disabled = id('next').disabled = areas.length < 2;
  const box = areas[focus];
  const w = Math.min(width, Math.max(154, box.width + 36));
  const h = Math.min(height, Math.max(46, box.height + 20));
  const x = Math.min(width - w, Math.max(0, Math.round(box.x + (box.width - w) / 2)));
  const y = Math.min(height - h, Math.max(0, Math.round(box.y + (box.height - h) / 2)));
  for (const [image, target] of [[view.original, 'before'], [view.revision, 'after']]) {
    const scale = Math.min(1, 720 / w, 260 / h);
    const crop = canvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    crop.getContext('2d').drawImage(image, x, y, w, h, 0, 0, crop.width, crop.height);
    id(target).replaceChildren(crop);
  }
  id('marker')?.remove();
  if (mark) {
    const marker = document.createElement('div');
    marker.id = 'marker';
    marker.style.left = 100 * box.x / width + '%';
    marker.style.top = 100 * box.y / height + '%';
    marker.style.width = 100 * box.width / width + '%';
    marker.style.height = 100 * box.height / height + '%';
    id('paper').append(marker);
    const scroll = id('scroll');
    const bounds = marker.getBoundingClientRect(), frame = scroll.getBoundingClientRect();
    scroll.scrollBy(bounds.left - frame.left + (bounds.width - frame.width) / 2,
      bounds.top - frame.top + (bounds.height - frame.height) / 2);
  }
}
id('next').onclick = () => detail(focus + 1, true);
id('prev').onclick = () => detail(focus - 1, true);

function draw() {
  if (!view) return;
  const { result: page, original, revision, changes } = view;
  const paper = id('paper');
  const { areas, number } = page;
  id('pageNumber').textContent = `${pageLabel(page)} · ${page.status}`;
  id('area').textContent = !page.original ? 'Only in revision' : !page.revision ? 'Only in original'
    : `${areas.length} area${areas.length === 1 ? '' : 's'} · ${fraction(page)} of pixels`;
  id('sizes').textContent = page.sizeChanged
    ? `A ${sizeLabel(page.original)} → B ${sizeLabel(page.revision)}` : sizeLabel(page.original || page.revision);
  id('legend').hidden = mode !== 'changes' || !areas.length || !page.original || !page.revision;
  for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  for (const button of id('pages').querySelectorAll('button')) {
    if (+button.value === number) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  paper.className = mode;
  paper.replaceChildren();
  zoom();
  for (const [image, name, n] of [[original, 'Original', page.originalPage], [revision, 'Revision', page.revisionPage]]) {
    image.setAttribute('aria-label', n ? `${name}, page ${n}` : `${name}, no page`);
    image.setAttribute('role', 'img');
  }
  changes.setAttribute('aria-label', `${pageLabel(page)}, ${page.status}`);
  changes.setAttribute('role', 'img');
  if (mode === 'changes') paper.append(changes);
  if (mode === 'side') {
    for (const [image, name, n] of [[original, 'A · Original', page.originalPage], [revision, 'B · Revision', page.revisionPage]]) {
      const panel = document.createElement('figure');
      const label = document.createElement('figcaption');
      label.textContent = n ? `${name} · Page ${n}` : name + ' (no page)';
      panel.append(label, image);
      paper.append(panel);
    }
  }
  if (mode === 'wipe') {
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.setAttribute('aria-label', 'Original on left, revision on right');
    const split = () => paper.style.setProperty('--split', slider.value + '%');
    slider.oninput = split;
    split();
    paper.append(original, revision, slider);
  }
  id('scroll').scrollTo(0, 0);
  detail(0);
}
function addPage({ changes, result }, position) {
  const { number, status } = result;
  const li = document.createElement('li');
  const button = document.createElement('button');
  const label = document.createElement('span');
  const text = document.createElement('small');
  text.textContent = status;
  if (status === 'Same') text.className = 'same';
  label.append(pageLabel(result), text);
  button.setAttribute('aria-label', [
    result.originalPage && 'Original page ' + result.originalPage,
    result.revisionPage && 'Revision page ' + result.revisionPage, status,
  ].filter(Boolean).join(', '));
  button.value = number;
  button.append(scaled(changes, 125), label);
  button.onclick = () => run(async signal => {
    const next = await inspect(docs, position, +id('tolerance').value, signal, canvas);
    signal.throwIfAborted();
    release(view);
    view = next;
    draw();
  });
  li.append(button);
  id('pages').append(li);
}

async function encode(image, format) {
  const blob = await new Promise(resolve => image.toBlob(resolve, 'image/' + format, .96));
  image.width = 0;
  if (!blob) throw Error('Could not prepare the report preview.');
  return new Uint8Array(await blob.arrayBuffer());
}

async function scan(signal) {
  clearResults();
  cards();
  if (!files.every(Boolean)) {
    const single = files.find(Boolean);
    if (single) {
      const doc = await open(single, signal);
      await doc.close();
    }
    return;
  }
  const tolerance = +id('tolerance').value;
  let index = 0;
  try {
    for (; index < 2; index++) {
      id('message').textContent = index ? 'Reading revision…' : 'Reading original…';
      const doc = await open(files[index], signal);
      signal.throwIfAborted();
      docs.push(doc);
    }
    id('message').textContent = 'Matching pages…';
    const pairs = await pagePairs(docs, id('pairing').value, signal, canvas);
    for (const position of pairs) {
      const { number } = position;
      id('message').textContent = `Comparing ${number} of ${pairs.length}…`;
      const current = await inspect(docs, position, tolerance, signal, canvas);
      try {
        signal.throwIfAborted();
        const { result } = current;
        results.push(result);
        addPage(current, position);
        if (result.status !== 'Same') {
          const images = await preview(current, canvas, encode);
          signal.throwIfAborted();
          previews.set(number, images);
        }
        if (!view || (view.result.status === 'Same' && result.status !== 'Same')) {
          release(view);
          view = current;
        }
      } finally {
        if (view !== current) release(current);
      }
    }
    id('workspace').hidden = false;
    id('empty').hidden = true;
    draw();
  } catch (error) {
    if (signal.aborted) return;
    clearResults();
    const where = ['Original', 'Revision', 'Comparison'][index];
    throw Error(`${where} — ${error.message}`);
  }
}

function select(index, list) {
  const chosen = [...list];
  if (!chosen.length) return;
  run(async signal => {
    if (chosen.length > 2) throw Error('Drop one PDF per slot or two together.');
    if (example) files = [null, null];
    example = false;
    if (chosen.length === 2) files = chosen;
    else files[index] = chosen[0];
    if (files[1] !== generated) generated = null;
    clearResults();
    cards();
    for (const file of chosen) checkFile(file);
    await scan(signal);
  });
}
slots.forEach((slot, index) => {
  const input = slot.querySelector('input');
  slot.querySelector('button').onclick = () => input.click();
  input.onchange = () => {
    select(index, input.files);
    input.value = '';
  };
  slot.ondragover = event => {
    event.preventDefault();
    if (!work) slot.classList.add('over');
  };
  slot.ondragleave = () => slot.classList.remove('over');
  slot.ondrop = event => {
    slot.classList.remove('over');
    event.preventDefault();
    select(index, event.dataTransfer.files);
  };
});
for (const type of ['dragover', 'drop']) window.addEventListener(type, event => event.preventDefault());
for (const button of modes) button.onclick = () => { mode = button.dataset.mode; draw(); };
id('zoom').onchange = zoom;
id('tolerance').onchange = id('pairing').onchange = () => run(scan);
id('clear').onclick = () => {
  work?.abort();
  work = generated = null;
  files = [null, null];
  example = false;
  id('html').value = id('css').value = '';
  notice();
  notice('', 'editError');
  clearResults();
  refresh();
};

function save(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 15000);
}
const data = () => review(files, results, +id('tolerance').value, id('pairing').value);
id('json').onclick = () => save(new Blob([JSON.stringify(data(), null, 2)], { type: 'application/json' }), 'comparison.json');
id('report').onclick = () => run(async signal => {
  id('message').textContent = 'Preparing report…';
  const pdf = await report(data(), previews, render, signal);
  signal.throwIfAborted();
  save(new Blob([pdf], { type: 'application/pdf' }), 'comparison.pdf');
});
id('save').onclick = () => save(generated, generated.name);
for (const button of document.querySelectorAll('.close')) button.onclick = () => button.closest('dialog').close();
id('learn').onclick = () => id('help').showModal();
function reset() {
  id('html').value = estimate(!insert, insert);
  id('css').value = css;
}
id('reset').onclick = reset;
id('edit').onclick = () => {
  if (!id('html').value && !id('css').value) reset();
  notice('', 'editError');
  id('editor').showModal();
};
id('editor').onkeydown = event => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    id('render').click();
  }
};
id('editor').addEventListener('close', () => {
  if (id('render').disabled && work && !id('editor').open) {
    work.abort();
    work = null;
    refresh();
  }
});
id('render').onclick = () => run(async signal => {
  const html = id('html').value;
  if (!html.trim()) throw Error('Enter HTML to render a revision.');
  id('render').disabled = true;
  id('render').textContent = 'Rendering…';
  try {
    const result = await render({ html, css: id('css').value, maxPages, signal });
    signal.throwIfAborted();
    const file = new File([result.pdf], 'html-revision.pdf', { type: 'application/pdf' });
    checkFile(file);
    generated = files[1] = file;
    example = false;
    id('render').disabled = false;
    id('editor').close();
    try { await scan(signal); } catch (error) { notice(error.message); }
  } finally {
    id('render').disabled = false;
    id('render').textContent = 'Render revision';
  }
}, 'editError');

function loadExample(withInsert = false) {
  run(async signal => {
    const examples = await Promise.all(['original.pdf', withInsert ? 'insert.pdf' : 'revision.pdf'].map(async name => {
      const response = await fetch(name, { signal });
      if (!response.ok) throw Error('Example unavailable. Choose your own PDFs.');
      return new File([await response.blob()], name, { type: 'application/pdf' });
    }));
    signal.throwIfAborted();
    files = examples;
    generated = null;
    example = true;
    insert = withInsert;
    id('pairing').value = 'content';
    mode = 'changes';
    id('zoom').value = '1';
    id('tolerance').value = '16';
    reset();
    await scan(signal);
  });
}
id('example').onclick = () => loadExample();
id('insert').onclick = () => loadExample(true);
loadExample(location.hash === '#insert');

// SPDX-License-Identifier: MIT
import { createRenderer, engineVersion, version } from '../fullbleed/client.js';
import { storeZip } from '../zip-store.js';
import { drawFrame, loadPhoto, maxPhotos, MiB, prepareFrame } from './images.js';
import { sheetLayout, number, filename } from './layout.mjs';
import { project, art } from './project.js';

const $ = id => document.getElementById(id);
const controls = document.querySelector('.controls');
const counts = [...document.querySelectorAll('[data-count]')];
const renderer = createRenderer({ assetBaseUrl: new URL('../fullbleed/', import.meta.url) });
const encoder = new TextEncoder();
const sampleTitle = 'Coast & country';
let photos = [], perPage = 6, current = 0, sample = false, importing = false;
let output, revision = 0, job, delay, layout, settings, dragIndex;
let layoutChosen = false, fitChosen = false;
$('runtime').textContent = 'Fullbleed for JavaScript ' + version + ' · Engine ' + engineVersion;
for (const item of art) {
  const link = document.createElement('a');
  link.href = item.page;
  link.textContent = item.title;
  link.target = '_blank';
  link.rel = 'noopener';
  const row = document.createElement('li');
  row.append(link, ' · ' + item.artist + ', ' + item.date);
  $('sources').append(row);
}

function icon(name, style) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.setAttribute('aria-hidden', 'true');
  if (style) svg.setAttribute('class', style);
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}
function status(message, state = 'busy') {
  $('status').textContent = message;
  $('status').dataset.state = state;
  $('retry').hidden = state !== 'error' || !photos.length;
}
function notice(message = '') {
  $('notice').hidden = !message;
  $('notice').textContent = message;
}
function switchView(edit) {
  $('workspace').dataset.view = edit ? 'edit' : 'preview';
  $('edit').setAttribute('aria-pressed', String(edit));
  $('preview').setAttribute('aria-pressed', String(!edit));
}
function refreshControls() {
  $('form').disabled = importing;
  $('items').inert = importing;
  $('example').hidden = sample;
  $('example').disabled = importing;
  $('clear').disabled = importing || !photos.length;
  $('add').disabled = importing || photos.length >= maxPhotos;
  $('add-text').textContent = sample || !photos.length ? 'Choose photos' :
    photos.length >= maxPhotos ? '12 photos added' : 'Add photos';
  $('tip').textContent = sample ? 'Try the sample or replace it with your photos.' :
    'Arrange your photos and edit the captions below.';
  $('total').textContent = photos.length + ' / ' + maxPhotos;
  $('demo-note').hidden = !sample;
  $('empty').hidden = !!photos.length;
}
function discard(images) {
  for (const photo of images) URL.revokeObjectURL(photo.url);
}
function clear() {
  if (importing || (!sample && photos.length && !confirm('Remove all photos and captions?'))) return;
  discard(photos);
  photos = [];
  current = 0;
  sample = false;
  $('title').value = '';
  $('fit').value = 'fit';
  notice();
  drawList();
  update();
}
function move(from, to) {
  if (importing || from === to || to < 0 || to >= photos.length) return;
  const [photo] = photos.splice(from, 1);
  photos.splice(to, 0, photo);
  current = Math.floor(to / perPage);
  drawList();
  $('items').children[to].focus();
  update();
}
function drawList() {
  $('items').replaceChildren();
  $('strip').replaceChildren();
  photos.forEach((photo, i) => {
    const row = document.createElement('li');
    row.draggable = true;
    row.tabIndex = -1;
    row.addEventListener('dragstart', event => {
      if (event.target.tagName === 'INPUT') return event.preventDefault();
      dragIndex = i;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(i + 1));
    });
    row.ondragover = event => {
      if (dragIndex !== undefined) {
        event.preventDefault();
        row.classList.add('over');
      }
    };
    row.ondragleave = () => row.classList.remove('over');
    row.ondragend = () => { dragIndex = undefined; };
    row.ondrop = event => {
      if (dragIndex === undefined) return;
      event.preventDefault();
      row.classList.remove('over');
      move(dragIndex, i);
      dragIndex = undefined;
    };
    const thumb = document.createElement('img');
    thumb.className = 'thumb';
    thumb.src = photo.url;
    thumb.alt = 'Photo ' + (i + 1);
    thumb.draggable = false;
    thumb.dataset.turn = photo.turn;
    const jump = document.createElement('button');
    const miniature = thumb.cloneNode();
    jump.append(miniature);
    jump.setAttribute('aria-label', 'Preview photo ' + (i + 1));
    jump.onclick = () => {
      show(Math.floor(i / perPage));
      switchView(false);
      $('preview').focus();
    };
    $('strip').append(jump);
    const label = document.createElement('div');
    label.className = 'caption';
    const caption = document.createElement('input');
    caption.setAttribute('aria-label', 'Caption ' + (i + 1));
    caption.autoComplete = 'off';
    caption.spellcheck = false;
    caption.value = photo.caption;
    caption.maxLength = 30;
    caption.disabled = $('labels').value !== 'captions';
    caption.placeholder = caption.disabled ? 'Caption off' : 'Add caption';
    caption.oninput = () => {
      photo.caption = caption.value;
      current = Math.floor(i / perPage);
      update(410);
    };
    const info = document.createElement('span');
    info.textContent = number(i + 1) + '  ·  ' + photo.width + ' × ' + photo.height;
    label.append(caption, info);
    row.append(icon('grip'), thumb, label);
    function action(name, style, text, fn, disabled = false) {
      const button = document.createElement('button');
      button.title = text;
      button.setAttribute('aria-label', text);
      button.append(icon(name, style));
      button.disabled = disabled;
      button.onclick = fn;
      row.append(button);
    }
    const id = 'photo ' + (i + 1);
    action('arrow', 'up', 'Move ' + id + ' up', () => move(i, i - 1), i === 0);
    action('arrow', 'down', 'Move ' + id + ' down', () => move(i, i + 1), i === photos.length - 1);
    action('turn', '', 'Rotate ' + id, () => {
      photo.turn = (photo.turn + 1) % 4;
      thumb.dataset.turn = photo.turn;
      miniature.dataset.turn = photo.turn;
      current = Math.floor(i / perPage);
      update();
    });
    action('x', '', 'Remove ' + id, () => {
      discard(photos.splice(i, 1));
      current = Math.floor(i / perPage);
      if (!photos.length && sample) {
        sample = false;
        $('fit').value = 'fit';
        if ($('title').value === sampleTitle) $('title').value = '';
      }
      drawList();
      ($('items').children[Math.min(i, photos.length - 1)] || $('add')).focus();
      update();
    });
    $('items').append(row);
  });
  refreshControls();
}

async function addFiles(files, demo = false) {
  if (importing || !files.length) return;
  const replace = demo || sample;
  const previous = replace ? [] : photos;
  if (files.length + previous.length > maxPhotos) {
    notice('Use up to 12 photos. Your current sheet is unchanged.');
    controls.scrollTop = 0;
    return;
  }
  const pending = [];
  notice();
  importing = true;
  refreshControls();
  invalidate();
  try {
    const sources = demo ? await Promise.all(files.map(async file => {
      const response = await fetch('./demo/' + file.name);
      if (!response.ok) throw new Error('The example could not load. Choose local photos or retry.');
      return response.blob();
    })) : files;
    for (const source of sources) {
      status('Preparing photo ' + (pending.length + 1) + ' of ' + files.length + '…');
      pending.push(await loadPhoto(source, demo ? files[pending.length].caption : ''));
    }
    if (replace) discard(photos);
    if (demo) {
      layoutChosen = fitChosen = false;
      chooseLayout(6);
      $('title').value = sampleTitle;
      $('fit').value = 'crop';
      $('labels').value = 'captions';
    } else if (sample) {
      if ($('title').value === sampleTitle) $('title').value = '';
      if (!fitChosen) $('fit').value = 'fit';
    }
    if (!demo && !layoutChosen && !previous.length) {
      chooseLayout([1, 2, 4, 6].find(n => n >= pending.length) || 6);
    }
    current = Math.floor(previous.length / perPage);
    photos = previous.concat(pending);
    sample = demo;
  } catch (error) {
    discard(pending);
    notice('Photo ' + (pending.length + 1) + ' of ' + files.length + ' — ' + error.message +
      (photos.length ? ' The existing set was kept.' : ''));
    controls.scrollTop = 0;
  } finally {
    importing = false;
    drawList();
    update(0);
  }
}

function invalidate() {
  revision++;
  clearTimeout(delay);
  job?.abort();
  output = null;
  $('download').disabled = $('project').disabled = true;
  const sheet = $('sheet');
  if (sheet.hasAttribute('src')) URL.revokeObjectURL(sheet.src);
  sheet.removeAttribute('src');
  sheet.hidden = true;
}

// Display a local sketch while the actual engine evaluates page breaks, glyphs and images.
function sketch() {
  const canvas = $('draft');
  const { width, height, top, pad, w, h, cols, labelSpace, gap, ink, accent, background } = layout;
  const scale = 1.5;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  if (settings.title) {
    ctx.fillStyle = ink;
    ctx.font = '27px DM,serif';
    ctx.fillText(settings.title, pad, 47, width - pad * 2 - 80);
    ctx.fillRect(pad, 64, width - 2 * pad, 1);
    ctx.fillStyle = accent;
    ctx.font = '9px Inter,sans-serif';
    ctx.fillText(number(current + 1) + ' / ' + number(layout.count), width - pad - 34, 44);
  }
  const start = current * perPage;
  photos.slice(start, start + perPage).forEach((photo, i) => {
    const x = pad + i % cols * (w + gap);
    const y = top + Math.floor(i / cols) * (h + gap + labelSpace);
    drawFrame(ctx, photo.thumb, photo.turn, settings.crop, x, y, w, h);
    if (labelSpace) {
      ctx.fillStyle = accent;
      ctx.font = '9px Inter,sans-serif';
      ctx.fillText(number(start + i + 1), x, y + h + 14);
      ctx.fillStyle = ink;
      if (settings.labels === 'captions') ctx.fillText(photo.caption, x + 20, y + h + 14, w - 22);
    }
  });
  canvas.hidden = false;
}
function show(index) {
  current = Math.max(0, Math.min(index, layout.count - 1));
  $('prev').disabled = current === 0;
  $('next').disabled = current + 1 >= layout.count;
  $('zoom').disabled = !layout.count;
  $('counter').textContent = layout.count ? (current + 1) + ' / ' + layout.count : '0 / 0';
  $('blank').hidden = !!layout.count;
  $('draft').hidden = true;
  if (!layout.count) {
    $('placeholder').textContent = 'Your sheet will appear here';
    return;
  }
  if (!output) return sketch();
  const sheet = $('sheet');
  if (sheet.hasAttribute('src')) URL.revokeObjectURL(sheet.src);
  sheet.src = URL.createObjectURL(new Blob([output.previews[current]], { type: 'image/png' }));
  sheet.alt = 'Rendered page ' + (current + 1) + ' of ' + layout.count;
  sheet.hidden = false;
}
function update(wait = 200) {
  invalidate();
  if (importing) return;
  settings = {
    paper: $('paper').value, landscape: $('orientation').value === 'landscape',
    perPage, title: $('title').value.trim(), theme: $('theme').value,
    crop: $('fit').value === 'crop', compact: $('quality').value === 'compact', labels: $('labels').value,
  };
  layout = sheetLayout(settings, photos.map(photo => photo.caption.trim()));
  $('size').textContent = (settings.paper === 'Letter' ? 'Letter' : 'A4') + ' · ' +
    (settings.landscape ? 'Landscape' : 'Portrait');
  show(current);
  if (!photos.length) return status('Choose photos to start.');
  status('Layout preview · Preparing PDF…');
  const token = revision;
  delay = setTimeout(() => render(token), wait);
}
async function render(token) {
  const controller = new AbortController();
  job = controller;
  const { html, css, count } = layout;
  try {
    const assets = {};
    let sum = 0;
    for (let i = 0; i < photos.length; i++) {
      const bytes = await prepareFrame(photos[i], layout, settings);
      if (token !== revision) return;
      sum += bytes.length;
      if (sum > 22 * MiB) throw new Error('Select Small quality or use fewer photos.');
      assets[filename(i + 1)] = bytes;
    }
    status('Layout preview · Rendering ' + count + (count === 1 ? ' page…' : ' pages…'));
    const result = await renderer.renderPdf({
      html, css, assets, defaultStyles: false, maxPages: maxPhotos, previewDpi: 82,
      timeoutMs: 100_000, signal: controller.signal,
    });
    if (token !== revision) return;
    if (result.pages !== count || result.previews.length !== count || result.missingGlyphs) {
      throw new Error('Check your title and captions. A page or character could not be printed.');
    }
    output = { ...result, html, css, assets, sample };
    show(current);
    $('download').disabled = $('project').disabled = false;
    status('PDF ready · ' + count + (count === 1 ? ' page' : ' pages') +
      ' · ' + Math.ceil(result.pdf.byteLength / 1024).toLocaleString() + ' KiB', 'ready');
  } catch (error) {
    if (token !== revision) return;
    const hint = {
      TIMEOUT: 'Try fewer images or Small quality.',
      MISSING_GLYPHS: 'A font is missing a character. Adjust the text and try again.',
      WORKER_FAILED: 'Could not load the renderer. Check your connection and retry.',
    };
    status(hint[error.code] || error.message || 'Could not render this sheet.', 'error');
  }
}
function download(bytes, type, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
$('project').onclick = async () => {
  const ready = output;
  if (!ready) return;
  $('project').disabled = true;
  try {
    const text = { ...project, 'sheet.html': ready.html, 'print.css': ready.css };
    if (ready.sample) text['sample-credits.json'] = JSON.stringify(art, null, 2);
    const entries = Object.entries(text).map(([name, value]) => ({ name, bytes: encoder.encode(value) }));
    for (const [name, bytes] of Object.entries(ready.assets)) entries.push({ name: 'assets/' + name, bytes });
    const font = await fetch('../fullbleed/fonts/DMSerifDisplay-Regular.ttf');
    if (!font.ok) throw new Error();
    const bytes = new Uint8Array(await font.arrayBuffer());
    if (output !== ready) return;
    entries.push({ name: 'DMSerifDisplay-Regular.ttf', bytes });
    download(storeZip(entries), 'application/zip', 'photo-sheet-project.zip');
    notice('Open START.md in the ZIP to render locally. The project contains prepared images and printed text.');
  } catch {
    if (ready === output) notice('Could not prepare the ZIP. Check your connection and retry.');
  } finally {
    if (ready === output) $('project').disabled = false;
  }
};
$('download').onclick = () => { if (output) download(output.pdf, 'application/pdf', 'photo-sheet.pdf'); };
$('title').oninput = () => update(410);
for (const selector of document.querySelectorAll('select')) {
  selector.onchange = () => {
    if (selector.id === 'fit') fitChosen = true;
    if (selector.id === 'labels') drawList();
    update();
  };
}
function chooseLayout(count) {
  perPage = count;
  for (const choice of counts) choice.setAttribute('aria-pressed', String(Number(choice.dataset.count) === count));
}
for (const button of counts) {
  button.onclick = () => {
    const first = current * perPage;
    layoutChosen = true;
    chooseLayout(Number(button.dataset.count));
    current = Math.floor(first / perPage);
    update();
  };
}
$('add').onclick = () => $('files').click();
$('files').onchange = event => {
  const list = [...event.target.files];
  event.target.value = '';
  if (list.length) addFiles(list);
};
for (const name of ['dragover', 'drop']) {
  document.addEventListener(name, event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    document.body.classList.toggle('dropping', name === 'dragover');
    if (name === 'drop') {
      switchView(true);
      addFiles([...event.dataTransfer.files]);
    }
  });
}
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
$('clear').onclick = clear;
$('example').onclick = () => {
  if (!photos.length || confirm('Replace all photos and captions with the sample?')) addFiles(art, true);
};
$('demo-note').onclick = () => { $('credits').open = true; };
$('prev').onclick = () => show(current - 1);
$('next').onclick = () => show(current + 1);
$('zoom').onclick = () => {
  const zoomed = $('board').classList.toggle('zoomed');
  $('zoom').setAttribute('aria-pressed', String(zoomed));
};
$('edit').onclick = () => switchView(true);
$('preview').onclick = () => switchView(false);
$('retry').onclick = () => update(0);
addFiles(art, true);

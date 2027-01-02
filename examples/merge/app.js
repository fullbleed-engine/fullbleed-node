// SPDX-License-Identifier: MIT
import { createRenderer } from './fullbleed/client.js';
import { getDocument, GlobalWorkerOptions } from './pdf.js';
import { checkSizes, limits, plan } from './selection.mjs';
import { sheetFor } from './cover.mjs';

const url = name => new URL(name, import.meta.url);
GlobalWorkerOptions.workerSrc = url('pdf.worker.js').href;
const renderer = createRenderer({ assetBaseUrl: url('fullbleed/') });
const id = name => document.getElementById(name);
const download = id('download');
const indexed = id('indexed');
let parts = [], demo = false, result = null, page = 1, timer, controller, task;
let revision = 0, screen = 0, currentURL;

function work(data, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(url('worker.js'), { type: 'module' });
    const abort = () => finish(reject, signal.reason);
    const timeout = setTimeout(() => finish(reject, new Error('Processing timed out. Try a smaller file.')), 90000);
    function finish(done, value) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      done(value);
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = async ({ data }) => {
      if (data.cover) {
        try {
          const { pdf } = await renderer.renderPdf({ ...data.cover, timeoutMs: 60000, signal });
          if (!signal.aborted) worker.postMessage({ pdf }, [pdf.buffer]);
        } catch (error) {
          finish(reject, new Error('Could not print the contents. Try simpler titles or turn off the contents page. ' + error.message));
        }
      } else if (data.problem) finish(reject, new Error(data.problem));
      else finish(resolve, data.result);
    };
    worker.onerror = () => finish(reject, new Error('Could not process these files. Try a smaller PDF.'));
    worker.postMessage(data);
  });
}

function warning(message = '') {
  id('error').textContent = message;
  id('error').hidden = !message;
}

function navigation() {
  id('prev').disabled = !result || page <= 1;
  id('next').disabled = !result || page >= result.total;
  id('first').disabled = !result || page === 1 || result.title === null;
  id('first').textContent = indexed.checked ? 'Contents' : 'Preview';
  id('page').textContent = result ? `${page} / ${result.total}` : '– / –';
}

function empty(text) {
  id('paper').hidden = true;
  id('placeholder').textContent = text;
  id('placeholder').hidden = false;
  id('jumps').replaceChildren();
}

function clearView() {
  screen++;
  if (task) task.destroy().catch(() => {});
  task = null;
}

function invalidate() {
  clearTimeout(timer);
  controller?.abort();
  clearView();
  revision++;
  controller = new AbortController();
  if (currentURL) URL.revokeObjectURL(currentURL);
  currentURL = null;
  result = null;
  download.removeAttribute('href');
  download.setAttribute('aria-disabled', 'true');
  navigation();
  warning();
  id('status').textContent = '';
  empty('Updating preview…');
  return revision;
}

function links() {
  if (page !== 1 || result.title === null) return;
  const sheet = sheetFor(result.sections.length);
  result.sections.forEach(({ start, name }, i) => {
    const link = document.createElement('button');
    link.setAttribute('aria-label', `Open ${name}, page ${start}`);
    link.style.cssText = `left:${sheet.inset / sheet.width * 100}%;width:${(1 - 2 * sheet.inset / sheet.width) * 100}%;top:${(sheet.top + i * sheet.step) / sheet.height * 100}%;height:${sheet.step / sheet.height * 100}%`;
    link.onclick = () => { show(start); id('first').focus(); };
    id('jumps').append(link);
  });
}

function fit() {
  const canvas = id('canvas'), area = id('preview');
  const factor = Math.min(area.clientWidth / canvas.width, area.clientHeight / canvas.height);
  id('paper').style.width = Math.floor(canvas.width * factor) + 'px';
  id('paper').style.height = Math.floor(canvas.height * factor) + 'px';
}
new ResizeObserver(fit).observe(id('preview'));

async function show(n) {
  if (!result || n < 1 || n > result.total) return;
  clearView();
  const serial = screen;
  page = n;
  navigation();
  empty('Drawing page…');
  try {
    task = getDocument({
      data: result.pdf.slice(), isEvalSupported: false, maxImageSize: 24000000,
      cMapUrl: url('cmaps/').href, standardFontDataUrl: url('standard_fonts/').href,
      iccUrl: url('iccs/').href, wasmUrl: url('wasm/').href,
    });
    const doc = await task.promise;
    if (serial !== screen) return;
    if (doc.numPages !== result.total) throw new Error('Unexpected page count.');
    const view = await doc.getPage(n);
    if (serial !== screen) return;
    const { width, height } = view.getViewport({ scale: 1 });
    const viewport = view.getViewport({ scale: 1700 / Math.max(width, height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await view.render({ canvas, viewport }).promise;
    if (serial !== screen) return;
    canvas.id = 'canvas';
    canvas.setAttribute('aria-label', `Merged PDF, page ${n} of ${doc.numPages}`);
    id('canvas').replaceWith(canvas);
    id('placeholder').hidden = true;
    id('paper').hidden = false;
    fit();
    links();
  } catch {
    if (serial === screen) empty('Preview unavailable. Open the download in a PDF reader to check this page.');
  } finally {
    if (serial === screen) clearView();
  }
}

function refresh(delay = 260) {
  const version = invalidate();
  if (!parts.length) return empty('Your PDF preview will appear here.');
  const title = indexed.checked ? id('title').value : null;
  try {
    plan(parts, title);
  } catch (error) {
    warning(error.message);
    return empty('Check the file settings.');
  }
  timer = setTimeout(async () => {
    try {
      const output = await work({ parts, title, style: id('style').value }, controller.signal);
      if (version !== revision) return;
      result = output;
      currentURL = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
      download.href = currentURL;
      download.removeAttribute('aria-disabled');
      id('status').textContent = `${output.total} page${output.total === 1 ? '' : 's'} · ${Math.ceil(result.pdf.length / 1024)} KB · Ready to download`;
      show(1);
    } catch (error) {
      if (version !== revision) return;
      warning(error.message);
      empty('No PDF generated.');
    }
  }, delay);
}

function redraw() {
  const list = id('list');
  list.replaceChildren();
  id('heading').textContent = demo ? 'Example files' : `Files (${parts.length})`;
  id('action').textContent = parts.length && !demo ? 'Add PDFs' : 'Choose PDFs';
  id('sample').hidden = demo;
  id('clear').hidden = !parts.length;
  id('hint').hidden = !parts.length;
  id('empty').hidden = !!parts.length;
  id('titleBox').hidden = !indexed.checked;
  for (const [i, part] of parts.entries()) {
    const item = id('row').content.firstElementChild.cloneNode(true);
    const field = name => item.querySelector('.' + name);
    field('number').textContent = String(i + 1).padStart(2, '0');
    field('filename').textContent = `${part.file} · ${part.pages} pg`;
    field('filename').title = part.file;
    const label = `file ${i + 1}, ${part.file}`;
    for (const [key, name, text] of [['name', 'section', 'Section name'], ['range', 'range', 'Pages']]) {
      const input = field(name);
      input.value = part[key];
      input.setAttribute('aria-label', text + ' for ' + label);
      input.oninput = () => { part[key] = input.value; refresh(); };
    }
    field('section').hidden = !indexed.checked;
    const move = to => {
      parts.splice(i, 1);
      if (to !== null) parts.splice(to, 0, part);
      if (!parts.length) demo = false;
      redraw();
      const target = list.children[to ?? Math.min(i, parts.length - 1)];
      const btn = target?.querySelector(to === null ? '.remove' : to < i ? '.up' : '.down');
      (btn && !btn.disabled ? btn : target?.querySelector('.range') ?? id('add')).focus();
      refresh(0);
    };
    field('up').disabled = i === 0;
    field('down').disabled = i === parts.length - 1;
    for (const [name, to] of [['up', i - 1], ['down', i + 1], ['remove', null]]) {
      const button = field(name);
      button.setAttribute('aria-label', button.title + ' ' + label);
      button.onclick = () => move(to);
    }
    list.append(item);
  }
}

function fileName(name) {
  return name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, limits.label) || 'Untitled';
}

async function add(files) {
  if (id('settings').disabled || files?.length === 0) return;
  const sample = !files;
  const version = invalidate();
  id('settings').disabled = true;
  empty('Reading PDFs…');
  try {
    if (sample) {
      files = await Promise.all(['trail.pdf', 'map.pdf', 'journal.pdf'].map(async name => {
        const response = await fetch(url(name));
        if (!response.ok) throw new Error('Could not read the sample. Choose your own PDFs.');
        return new File([await response.arrayBuffer()], name);
      }));
    }
    const keep = demo || sample ? [] : parts;
    checkSizes([...keep.map(part => part.bytes.byteLength), ...files.map(file => file.size)]);
    const incoming = await Promise.all(files.map(async (file, i) => ({
      file: file.name, bytes: new Uint8Array(await file.arrayBuffer()), range: '',
      name: sample ? ['Trail notes', 'Route map', 'Plant journal'][i] : fileName(file.name),
    })));
    const counts = await work({ check: incoming.map(p => p.bytes) }, controller.signal);
    if (revision !== version) return;
    const updated = [...keep, ...incoming.map((part, i) => ({ ...part, pages: counts[i] }))];
    if (updated.reduce((sum, p) => sum + p.pages, 0) > limits.pages) throw new RangeError('Choose at most 200 source pages in total.');
    if (sample) {
      id('title').value = 'Pacific Headlands';
      id('style').value = 'landscape';
      indexed.checked = true;
    }
    else if (demo || id('title').value === 'Pacific Headlands') id('title').value = 'Contents';
    demo = sample;
    parts = updated;
    redraw();
    refresh(0);
  } catch (error) {
    if (revision !== version) return;
    warning(error.message + (parts.length ? ' No files were added. Edit the list to rebuild your PDF.' : ''));
    empty('Choose a different PDF.');
  } finally {
    id('settings').disabled = false;
  }
}

id('files').onchange = event => {
  const files = [...event.target.files];
  event.target.value = '';
  add(files);
};
id('add').onclick = () => id('files').click();
id('sample').onclick = () => add();
id('clear').onclick = () => {
  parts = [];
  demo = false;
  id('title').value = 'Contents';
  redraw();
  refresh();
  id('add').focus();
};
id('title').oninput = () => refresh();
id('style').onchange = () => refresh(0);
indexed.onchange = () => { redraw(); refresh(0); };
id('prev').onclick = () => show(page - 1);
id('next').onclick = () => show(page + 1);
id('first').onclick = () => show(1);
document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  document.body.classList.add('drag');
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('drag');
});
document.addEventListener('drop', event => {
  event.preventDefault();
  document.body.classList.remove('drag');
  add([...event.dataTransfer.files]);
});
redraw();
add();

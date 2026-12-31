// SPDX-License-Identifier: MIT
import Quill, { Delta } from 'quill';
import 'quill/dist/quill.snow.css';
import './style.css';
import { getNoticesUrl, renderPdf } from 'fullbleed/download';
import { prepareQuill } from 'fullbleed/quill';
import workshop from './workshop.json?raw';
import { layout } from './layout.js';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pages = find('pages');
const message = find('message');
const status = find('status');
const button = find<HTMLButtonElement>('download');
const file = find<HTMLInputElement>('file');
find<HTMLAnchorElement>('notices').href = String(getNoticesUrl());

const { maxPages, ...settings } = layout;
const formats = ['header', 'bold', 'italic', 'underline', 'strike', 'list', 'blockquote',
    'align', 'color', 'image', 'indent', 'background', 'link'];
const editor = new Quill('#editor', {
  theme: 'snow',
  placeholder: 'Write your document…',
  formats,
  modules: { toolbar: [
    [{ header: [1, 2, 3, false] }],
    ['bold', 'italic', 'underline'],
    [{ color: [] }, { align: [] }],
    [{ list: 'ordered' }, { list: 'bullet' }, 'blockquote'],
    ['link', 'image', 'clean'],
  ] },
});
editor.root.setAttribute('aria-label', 'Document content');
editor.root.setAttribute('role', 'textbox');
editor.root.setAttribute('aria-multiline', 'true');
let changed = false;
let pending: AbortController | undefined;
let timer: number | undefined;
let pdf: Uint8Array<ArrayBuffer> | undefined;
let images: string[] = [];

function download(data: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function report(error: unknown) {
  message.textContent = error instanceof Error ? error.message : 'Unable to read this draft.';
}

// Invalidate the previous PDF synchronously on every edit. Only the newest
// worker can publish its pages and the exact PDF those images came from.
function schedule(delay = 400) {
  window.clearTimeout(timer);
  pending?.abort();
  pdf = undefined;
  button.disabled = true;
  pages.replaceChildren();
  images.forEach(url => URL.revokeObjectURL(url));
  images = [];
  message.textContent = '';
  status.textContent = 'Updating…';
  const task = new AbortController();
  pending = task;
  timer = window.setTimeout(async () => {
    try {
      const job = prepareQuill(editor, settings);
      const result = await renderPdf({ ...job, maxPages, previewDpi: 96, signal: task.signal });
      if (task.signal.aborted) return;
      for (const [i, data] of result.previews.entries()) {
        const page = new Image();
        page.alt = `Page ${i + 1} of ${result.pages}`;
        page.src = URL.createObjectURL(new Blob([data], { type: 'image/png' }));
        images.push(page.src);
        pages.append(page);
      }
      pdf = result.pdf;
      button.disabled = false;
      status.textContent = `Letter · ${result.pages} page${result.pages === 1 ? '' : 's'}`;
    } catch (error) {
      if (task.signal.aborted) return;
      report(error);
      status.textContent = 'Check your draft';
    }
  }, delay);
}

button.onclick = () => {
  if (pdf) download(new Blob([pdf], { type: 'application/pdf' }), 'handout.pdf');
};

find('save').onclick = () => {
  const json = JSON.stringify(editor.getContents(), null, 2);
  download(new Blob([json], { type: 'application/json' }), 'draft.json');
};

function replace(draft: Delta) {
  if (changed && !confirm('Replace your current draft? Save a JSON copy first if you need it.')) return;
  editor.setContents(draft, 'silent');
  editor.history.clear();
  editor.root.scrollTop = 0;
  changed = false;
  schedule(0);
}

function reset() {
  replace(new Delta(JSON.parse(workshop).ops));
}
find('reset').onclick = reset;
find('open').onclick = () => file.click();
file.onchange = async () => {
  const source = file.files?.[0];
  file.value = '';
  if (!source) return;
  try {
    if (source.size > 4 * 1024 * 1024) throw new Error('Choose a JSON file under 4 MiB.');
    const raw = JSON.parse(await source.text(), (key, value) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid Delta key.');
      return value;
    });
    // Check input, including URLs and image bytes, before putting it into Quill.
    const initial = prepareQuill(raw, settings);
    const candidate = new Delta(Array.isArray(raw) ? raw : raw.ops);
    const test = new Quill(document.createElement('div'), {
      formats, modules: { toolbar: false }, readOnly: true,
    });
    test.setContents(candidate, 'silent');
    const normalized = test.getContents();
    const after = prepareQuill(normalized, settings);
    if (initial.html !== after.html ||
        Object.entries(initial.assets).some(([name, bytes]) => {
          const next = after.assets[name];
          return !next || bytes.length !== next.length || bytes.some((v, i) => next[i] !== v);
        })) {
      throw new Error('This editor would change some formatting. Your original draft is still open.');
    }
    replace(normalized);
  } catch (error) {
    report(error);
  }
};

editor.on('text-change', () => {
  changed = true;
  schedule();
});
reset();

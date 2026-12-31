// SPDX-License-Identifier: MIT
import { stylesheet } from './editor.js';
import { elementTools } from './element.js';

const invalid = message => { throw new TypeError(message); };
const { download, filename } = elementTools(invalid);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = value => value.replace(/[&<>"]/g, char => entities[char]);
const lineFormats = new Set(['header', 'list', 'blockquote', 'code-block', 'align', 'indent']);
const inlineFormats = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'script', 'link',
  'color', 'background', 'font', 'size']);
const imageFormats = new Set(['width', 'height', 'alt', 'link']);
const rules = `
.fb-quill p, .fb-quill blockquote { white-space: pre-wrap; overflow-wrap: anywhere; }
.fb-quill p.fb-list { margin-bottom: 4pt; }
.fb-quill pre { font-family: monospace; font-size: 10pt; }
.fb-quill img { vertical-align: middle; }
.fb-quill sup, .fb-quill sub { font-size: .75em; }
`;

function color(value, path) {
  if (typeof value === 'string' && (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ||
    (/^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(value) &&
      value.match(/\d+/g).every(n => Number(n) <= 255)))) return value;
  invalid(`${path}: use a hex or rgb() color.`);
}

function size(value, path) {
  if (value === 'small') return '.75em';
  if (value === 'large') return '1.5em';
  if (value === 'huge') return '2.5em';
  if ((typeof value === 'number' || typeof value === 'string') &&
      /^[1-9]\d{0,2}(?:px|pt)?$/.test(String(value)) && parseInt(value, 10) <= 512) {
    return /^\d+$/.test(String(value)) ? `${value}px` : value;
  }
  invalid(`${path}: use small, large, huge or a positive size up to 512px or 512pt.`);
}

function linked(content, url, path) {
  if (url === undefined) return content;
  if (typeof url !== 'string' || !/^(https?:\/\/|mailto:|tel:)/i.test(url) ||
      /[\x00-\x20\x7f]/.test(url) || !URL.canParse(url)) {
    invalid(`${path}: expected an absolute HTTP, HTTPS, tel or mailto link.`);
  }
  return `<a href="${escape(url)}">${content}</a>`;
}

function inline(text, a, path) {
  const styles = [];
  if (a.color !== undefined) styles.push(`color:${color(a.color, path)}`);
  if (a.background !== undefined) styles.push(`background-color:${color(a.background, path)}`);
  if (a.size !== undefined) styles.push(`font-size:${size(a.size, path)}`);
  if (a.font !== undefined) {
    if (a.font === 'serif') styles.push('font-family:DM Serif Display');
    else if (a.font === 'monospace') styles.push('font-family:monospace');
    else invalid(`${path}: use serif or monospace.`);
  }
  let result = escape(text);
  if (a.script !== undefined) {
    if (a.script !== 'super' && a.script !== 'sub') invalid(`${path}: use super or sub.`);
    result = a.script === 'super' ? `<sup>${result}</sup>` : `<sub>${result}</sub>`;
  }
  for (const [key, tag] of [['bold', 'strong'], ['italic', 'em'], ['underline', 'u'],
    ['strike', 's'], ['code', 'code']]) {
    if (a[key] === true) result = `<${tag}>${result}</${tag}>`;
    else if (a[key] !== undefined) invalid(`${path}: expected true for ${key}.`);
  }
  if (styles.length) result = `<span style="${styles.join(';')}">${result}</span>`;
  return linked(result, a.link, path);
}

// Keep original src values out of the markup, including filenames and URLs.
function picture(src, a, path, images, names, assets) {
  if (typeof src !== 'string' || !src) invalid(`${path}: expected an image src.`);
  if (src.length > 12 * 1024 * 1024) invalid(`${path}: image source is too long.`);
  if (!names.has(src)) {
    if (names.size >= 128) invalid(`${path}: use at most 128 distinct images.`);
    let bytes;
    if (Object.hasOwn(images, src)) {
      bytes = images[src];
    } else if (/^data:image\/(?:png|jpeg);base64,/i.test(src)) {
      try {
        bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), ch => ch.charCodeAt(0));
      } catch { invalid(`${path}: invalid base64 image.`); }
    } else {
      invalid(`${path}: supply this image in options.images using its exact src.`);
    }
    if (!(bytes instanceof Uint8Array)) invalid(`${path}: expected image bytes.`);
    const used = Object.values(assets).reduce((total, data) => total + data.length, 0);
    if (used + bytes.length > 8 * 1024 * 1024) invalid(`${path}: images exceed 8 MiB.`);
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => b === bytes[i]);
    if (!png && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)) {
      invalid(`${path}: expected a PNG or JPEG image.`);
    }
    const name = `quill-${names.size + 1}.${png ? 'png' : 'jpg'}`;
    names.set(src, name);
    // Snapshot even Buffer views. The renderer may outlive a caller's mutation.
    assets[name] = new Uint8Array(bytes);
  }
  if (a.alt !== undefined && typeof a.alt !== 'string') invalid(`${path}: expected image alt text.`);
  let dimensions = '';
  for (const attr of ['width', 'height']) {
    const n = a[attr];
    if (n === undefined) continue;
    if (!['string', 'number'].includes(typeof n) || !/^[1-9]\d{0,3}$/.test(String(n))) {
      invalid(`${path}: use a positive integer image ${attr} in pixels.`);
    }
    dimensions += ` ${attr}="${n}"`;
  }
  return linked(`<img src="assets/${names.get(src)}" alt="${escape(a.alt ?? '')}"${dimensions}>`, a.link, path);
}

function paragraph(body, a, path, counters) {
  const depth = a.indent === undefined ? 0 : a.indent;
  if (!Number.isInteger(depth) || depth < 0 || depth > 8) invalid(`${path}: use an indent from 0 to 8.`);
  if (['header', 'list', 'blockquote', 'code-block'].filter(k => a[k] !== undefined).length > 1) {
    invalid(`${path}: conflicting line formats.`);
  }
  let tag = 'p', cls = '', lead = '';
  if (a.list === undefined) counters.length = 0;
  else {
    counters.length = depth + 1;
    if (a.list === 'ordered') {
      counters[depth] = (counters[depth] ?? 0) + 1;
      lead = `${counters[depth]}.`;
    } else {
      counters[depth] = 0;
      if (a.list === 'bullet') lead = '•';
      else if (a.list === 'checked') lead = '[x]';
      else if (a.list === 'unchecked') lead = '[ ]';
      else invalid(`${path}: unknown list type.`);
    }
    cls = ' class="fb-list"';
    lead = `<span class="fb-check">${lead}</span> `;
  }
  if (a.header !== undefined) {
    if (!Number.isInteger(a.header) || a.header < 1 || a.header > 6) invalid(`${path}: use a heading level 1–6.`);
    tag = `h${a.header}`;
  } else if (a.blockquote !== undefined) {
    if (a.blockquote !== true) invalid(`${path}: expected true for blockquote.`);
    tag = 'blockquote';
  } else if (a['code-block'] !== undefined) {
    if (a['code-block'] !== true && typeof a['code-block'] !== 'string') invalid(`${path}: invalid code block.`);
    tag = 'pre';
  }
  const styles = [];
  if (a.align !== undefined) {
    if (!['left', 'right', 'center', 'justify'].includes(a.align)) invalid(`${path}: invalid alignment.`);
    styles.push(`text-align:${a.align}`);
  }
  if (depth) styles.push(`margin-left:${depth * 16}pt`);
  // Isolate the whole line, never each mark. The pinned engine lays out
  // mixed LTR runs as an inline group and aligns that group on its bidi path.
  if (body && (a.align === 'right' || a.align === 'center')) {
    body = `<bdi dir="ltr">${lead}${body}</bdi>`;
    lead = '';
  }
  const style = styles.length ? ` style="${styles.join(';')}"` : '';
  return `<${tag}${cls}${style}>${lead}${body || '<br>'}</${tag}>`;
}

/** Convert a complete Quill Delta, not a text-change patch. No editor runtime required. */
export function prepareQuill(source, options = {}) {
  if (!record(options)) invalid('Pass Quill options as an object.');
  const { paper = 'A4', theme = 'field', images = {}, css = '', ...unknown } = options;
  for (const key of Object.keys(unknown)) invalid(`Unknown Quill option: ${key}.`);
  if (!record(images)) invalid('Pass a map from image src to PNG or JPEG bytes.');
  if (typeof css !== 'string') invalid('Provide print CSS as a string.');
  const print = stylesheet(paper, theme, rules + css);
  const doc = typeof source?.getContents === 'function' ? source.getContents() : source;
  const ops = Array.isArray(doc) ? doc : doc?.ops;
  if (!Array.isArray(ops) || ops.length === 0) invalid('Expected Quill getContents() or a nonempty Delta.');
  const assets = {}, names = new Map(), counters = [], output = [];
  if (ops.length > 10000) invalid('Use at most 10000 Quill operations.');
  let line = [], remaining = 2_000_000;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i], path = `ops[${i}]`;
    if (!record(op) || !Object.hasOwn(op, 'insert') ||
        Object.keys(op).some(k => k !== 'insert' && k !== 'attributes')) {
      invalid(`${path}: use the complete document from getContents(), without retain or delete.`);
    }
    const a = op.attributes === undefined ? {} : op.attributes;
    if (!record(a)) invalid(`${path}: expected an attributes object.`);
    const insert = op.insert;
    if (typeof insert === 'string') {
      if (!insert || /[\r\x00]/.test(insert)) invalid(`${path}: use nonempty text with LF line endings.`);
      for (const key of Object.keys(a)) {
        if (lineFormats.has(key)) {
          if (!insert.includes('\n')) invalid(`${path}: apply ${key} to a newline.`);
        } else if (!inlineFormats.has(key)) invalid(`${path}: unsupported Quill format "${key}".`);
      }
      // A newline closes the entire line, even across previous operations.
      remaining -= insert.length;
      if (remaining < 0) invalid('Document text exceeds two million UTF-16 code units.');
      const parts = insert.split('\n', 10002);
      if (output.length + parts.length > 10001) invalid('Use at most 10000 Quill lines.');
      for (let j = 0; j < parts.length; j++) {
        if (j > 0) {
          output.push(paragraph(line.join(''), a, path, counters));
          line = [];
        }
        if (parts[j]) line.push(inline(parts[j], a, path));
      }
    } else {
      if (!record(insert) || Object.keys(insert).length !== 1 || !Object.hasOwn(insert, 'image')) {
        invalid(`${path}: only text and image inserts are supported.`);
      }
      for (const key of Object.keys(a)) {
        if (!imageFormats.has(key)) invalid(`${path}: unsupported image format "${key}".`);
      }
      line.push(picture(insert.image, a, path, images, names, assets));
    }
  }
  if (line.length) invalid('A complete Quill document ends with a newline. Use getContents().');
  return { html: `<div class="fb-quill">${output.join('')}</div>`, css: print, defaultStyles: false, assets };
}

/** Render in a browser worker. Do not offer stale text or images for download. */
export async function downloadQuillPdf(source, options = {}) {
  if (!record(options)) invalid('Pass Quill download options as an object.');
  const { fileName = 'document.pdf', fonts, previewDpi, maxPages, timeoutMs, signal,
    allowMissingGlyphs, ...layout } = options;
  filename(fileName);
  const initial = prepareQuill(source, layout);
  const { renderPdf, FullbleedError } = await import('fullbleed/download');
  const result = await renderPdf({ ...initial, fonts, previewDpi, maxPages, timeoutMs, signal, allowMissingGlyphs });
  if (signal?.aborted) throw new FullbleedError('ABORTED', 'PDF rendering was aborted.');
  const latest = prepareQuill(source, layout);
  if (latest.html !== initial.html || latest.css !== initial.css ||
      Object.entries(initial.assets).some(([key, bytes]) => {
        const other = latest.assets[key];
        return !other || bytes.length !== other.length || bytes.some((v, i) => v !== other[i]);
      })) {
    throw new FullbleedError('DOCUMENT_CHANGED', 'The document changed while printing. Try again.');
  }
  download(result, fileName);
  return result;
}

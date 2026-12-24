// SPDX-License-Identifier: MIT
// Shared by the converter worker and the standalone Node project.
export const limit = 8 * 1024 * 1024;
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const mimeTypes = ['image/png', 'image/jpeg'];
const ansi = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;
const tooLong = 'Choose fewer cells or clear large outputs in a copy of the notebook.';

function text(v) {
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && v.every(x => typeof x === 'string')) return v.join('');
  throw new Error('Expected text or a list of strings.');
}

export function readNotebook(bytes) {
  if (bytes.length > limit) throw new Error('Open a notebook up to 8 MiB.');
  let book;
  try { book = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error('Choose a saved UTF-8 .ipynb notebook with valid JSON.'); }
  if (book?.nbformat !== 4 || !Array.isArray(book.cells) || !book.cells.length) {
    throw new Error('Choose a Jupyter notebook in format 4 with at least one cell.');
  }
  if (book.cells.length > 2000) throw new Error('Choose a notebook with up to 2,000 cells.');
  return book;
}

export function selection(range, count) {
  if (typeof range !== 'string' || range.length > 120) throw new Error('Use a short list of cell numbers.');
  if (!range.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const selected = new Set();
  for (const part of range.split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    const start = Number(match?.[1]), end = Number(match?.[2] || start);
    if (!start || end < start || end > count) {
      throw new Error(`Use cell numbers from 1 to ${count} in notebook order. Try 1 or 1-${count}.`);
    }
    for (let i = start; i <= end; i++) selected.add(i);
  }
  return [...selected].sort((a, b) => a - b);
}

// Read dimensions before the asset reaches the decoder. Accept baseline and
// progressive JPEG frames, skipping length-prefixed metadata segments.
function dimensions(data, mime) {
  const view = new DataView(data.buffer, data.byteOffset, data.length);
  if (mime === 'image/png') {
    if (data.length >= 33 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a
        && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
      return [view.getUint32(16), view.getUint32(20)];
    }
  } else if (data[0] === 255 && data[1] === 216) {
    for (let pos = 2; pos + 4 <= data.length;) {
      if (data[pos] !== 255) break;
      while (data[pos] === 255) pos++;
      const marker = data[pos++];
      if (marker === 218 || marker === 217 || pos + 2 > data.length) break;
      const length = view.getUint16(pos);
      if (length < 2 || pos + length > data.length) break;
      if ([192, 193, 194].includes(marker) && length >= 8) {
        return [view.getUint16(pos + 5), view.getUint16(pos + 3)];
      }
      pos += length;
    }
  }
  throw new Error('Check the embedded PNG or JPEG.');
}

// Only accept a simple, rectangular data frame. Never pass an HTML output,
// its attributes, CSS or nested markup to the engine or the browser DOM.
function dataFrame(html, utils) {
  const cleaned = html.trim().replace(/^<div>\s*/i, '').replace(/<\/div>$/i, '').trimEnd()
    .replace(/^<style\b[^>]*>[^<]*<\/style>\s*/i, '');
  const frame = /^<table\b[^>]*>([\s\S]*)<\/table>$/i.exec(cleaned);
  if (!frame) return '';
  const tags = /<(\/?)(thead|tbody|tr|th|td)\b([^>]*)>/ig;
  const stack = [];
  let pos = 0, width = 0, columns = 0, rows = 0, result = '';
  for (const token of frame[1].matchAll(tags)) {
    const content = frame[1].slice(pos, token.index);
    const part = token[2].toLowerCase();
    const parent = stack.at(-1);
    pos = token.index + token[0].length;
    if (content.includes('<') || /\b(?:rowspan|colspan)\b/i.test(token[3])) return '';
    if (token[1]) {
      if (stack.pop() !== part) return '';
      if (part === 'td' || part === 'th') {
        result += utils.escapeHtml(utils.unescapeAll(content.replaceAll('\\', '\\\\')));
      } else if (content.trim()) return '';
      if (part === 'tr') {
        width ||= columns;
        if (!width || columns !== width || width > 8 || ++rows > 500) return '';
        columns = 0;
      }
      result += '</' + part + '>';
    } else {
      if (content.trim()) return '';
      if (part === 'td' || part === 'th') {
        if (parent !== 'tr') return '';
        columns++;
      } else if (part === 'tr' ? parent && !['thead', 'tbody'].includes(parent) : parent) return '';
      stack.push(part);
      result += '<' + part + '>';
    }
  }
  return rows && !stack.length && !frame[1].slice(pos).trim() ? '<table>' + result + '</table>' : '';
}

export function compose(MarkdownIt, book, { mode = 'report', paper = 'A4', range = '' } = {}) {
  if (!['report', 'review', 'source'].includes(mode) || !['A4', 'Letter'].includes(paper)) {
    throw new Error('Choose a print style and A4 or Letter paper.');
  }
  const cells = selection(range, book.cells.length);
  const md = new MarkdownIt({ html: false, linkify: false, maxNesting: 20 });
  const escape = md.utils.escapeHtml;
  const assets = {}, notices = new Set();
  let current, pictures = 0, pixels = 0, size = 0, results = 0, inputs = 0;
  function warn(message) { notices.add(`Cell ${current} · ${message}`); }
  function bounded(value) {
    const s = text(value);
    size += s.length;
    if (size > 400000) throw new Error(tooLong);
    return s;
  }
  function picture(encoded, mime) {
    if (++pictures > 50) throw new Error(tooLong);
    let bytes;
    try { bytes = Uint8Array.from(atob(text(encoded)), ch => ch.charCodeAt(0)); }
    catch { throw new Error('Check the embedded image data.'); }
    const [w, h] = dimensions(bytes, mime);
    pixels += w * h;
    if (!w || !h || w > 8192 || h > 8192 || pixels > 20000000) throw new Error(tooLong);
    const name = 'figure-' + pictures + (mime === 'image/png' ? '.png' : '.jpg');
    assets[name] = bytes;
    const scale = Math.min(0.75, 490 / w, 415 / h);
    return `<img src="assets/${name}" style="width:${(w * scale).toFixed(2)}pt;height:${(h * scale).toFixed(2)}pt">`;
  }
  md.renderer.rules.link_open = md.renderer.rules.link_close = () => '';
  md.renderer.rules.image = (tokens, index, options, env) => {
    const token = tokens[index];
    const src = token.attrGet('src') || '';
    if (src.startsWith('attachment:')) {
      let name;
      try { name = decodeURIComponent(src.slice(11)); } catch {}
      if (name && Object.hasOwn(env, name)) {
        const entry = env[name];
        for (const mime of mimeTypes) if (isObject(entry) && Object.hasOwn(entry, mime)) return picture(entry[mime], mime);
      }
    }
    for (const mime of mimeTypes) {
      const prefix = 'data:' + mime + ';base64,';
      if (src.startsWith(prefix)) return picture(src.slice(prefix.length), mime);
    }
    warn('External or unsupported image replaced by its label.');
    return '<em>[' + escape(token.content || 'Image') + ']</em>';
  };
  const pre = (raw, kind) => `<pre class="${kind}">${escape(bounded(raw).replace(ansi, '').replace(/\r\n?/g, '\n').trimEnd())}</pre>`;
  function output(item) {
    if (item?.output_type === 'stream') return pre(item.text, item.name === 'stderr' ? 'error' : 'result');
    if (item?.output_type === 'error') {
      const report = Array.isArray(item.traceback) && item.traceback.length
        ? item.traceback.map(text).join('\n') : text(item.ename ?? 'Error') + ': ' + text(item.evalue ?? '');
      return pre(report, 'error');
    }
    const data = item?.data;
    if (['execute_result', 'display_data'].includes(item?.output_type) && isObject(data)) {
      for (const mime of mimeTypes) {
        if (Object.hasOwn(data, mime)) return '<div class="chart">' + picture(data[mime], mime) + '</div>';
      }
      if ('text/html' in data) {
        const table = dataFrame(bounded(data['text/html']), md.utils);
        if (table) return table;
      }
      if ('text/markdown' in data) return md.render(bounded(data['text/markdown']), {});
      if ('text/plain' in data) {
        if (Object.keys(data).length > 1) warn('Rich output printed as plain text.');
        return pre(data['text/plain'], 'result');
      }
    }
    warn('No printable output. Save a PNG or plain text version.');
    return '<p class="error">[Output unavailable]</p>';
  }

  const parts = [];
  for (current of cells) {
    const cell = book.cells[current - 1];
    try {
      if (!isObject(cell)) throw new Error('Invalid cell.');
      const meta = cell.metadata ?? {}, tags = meta.tags ?? [];
      if (!isObject(meta) || !Array.isArray(tags) || !tags.every(tag => typeof tag === 'string')) {
        throw new Error('Check the cell metadata.');
      }
      if (tags.includes('remove-cell')) continue;
      const hideSource = tags.includes('remove-input') || meta.transient?.remove_source || meta.jupyter?.source_hidden;
      if (cell.cell_type === 'markdown') {
        if (!hideSource) parts.push(md.render(bounded(cell.source), cell.attachments ?? {}));
      } else if (cell.cell_type === 'raw') {
        if (meta.format && meta.format !== 'text/plain') warn('Format-specific raw cell omitted.');
        else if (!hideSource) parts.push(pre(cell.source, 'result'));
      } else if (cell.cell_type === 'code') {
        if (mode !== 'report' && !hideSource && text(cell.source).trim()) {
          inputs++;
          parts.push(`<div class="caption">CODE &nbsp; / &nbsp; CELL ${current}</div>`, pre(cell.source, 'input'));
        }
        if (mode !== 'source' && !meta.jupyter?.outputs_hidden
            && !tags.includes('remove-output') && !tags.includes('remove-outputs')) {
          if (!Array.isArray(cell.outputs)) throw new Error('Check the saved outputs.');
          for (const item of cell.outputs) {
            if (++results > 1500) throw new Error(tooLong);
            parts.push(output(item));
          }
        }
      } else throw new Error('Unknown cell type.');
    } catch (e) {
      throw new Error(`Cell ${current} · ${e.message}`);
    }
  }
  const body = parts.join('\n');
  if (!body.replace(/<(?!img\b)[^>]*>/g, '').trim()) throw new Error('Nothing to print. Include code, change the cell range or save outputs first.');
  const html = '<!doctype html><html><body>' + body + '</body></html>';
  return { job: { html, assets, maxPages: 40 }, notices: [...notices],
    summary: { count: book.cells.length, selected: cells.length, inputs, results, pictures } };
}

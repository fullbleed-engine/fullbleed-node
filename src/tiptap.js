// SPDX-License-Identifier: MIT
import { stylesheet } from './editor.js';
import { elementTools } from './element.js';

const invalid = message => { throw new TypeError(message); };
const { download, filename } = elementTools(invalid);
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = text => text.replace(/[&<>"]/g, ch => entities[ch]);

function color(value, path) {
  // JSON color attributes can be CSS from a pasted fragment. Never emit arbitrary style values.
  if (typeof value === 'string' && (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ||
      /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i.test(value))) return value;
  invalid(`${path}: use a hex or rgb() color.`);
}

function markTag(mark, path) {
  if (!record(mark) || typeof mark.type !== 'string') invalid(`${path}: expected a mark.`);
  const a = mark.attrs ?? {};
  if (!record(a)) invalid(`${path}: expected mark attributes.`);
  switch (mark.type) {
    case 'bold': return 'strong';
    case 'italic': return 'em';
    case 'underline': return 'u';
    case 'strike': return 's';
    case 'subscript': return 'sub';
    case 'superscript': return 'sup';
    case 'code': return 'code';
    case 'highlight': return a.color ? `mark style="background-color:${color(a.color, path)}"` : 'mark';
    case 'textStyle': {
      let styles = '';
      if (a.color) styles += `color:${color(a.color, path)};`;
      if (a.backgroundColor) styles += `background-color:${color(a.backgroundColor, path)};`;
      return styles ? `span style="${styles}"` : 'span';
    }
    case 'link': {
      const url = a.href;
      if (typeof url !== 'string' || !/^(https?:\/\/|mailto:)/i.test(url) ||
          /[\x00-\x20\x7f]/.test(url) || !URL.canParse(url)) {
        invalid(`${path}: use an absolute HTTP, HTTPS or mailto link.`);
      }
      return `a href="${escape(url)}"`;
    }
    default: invalid(`${path}: unsupported mark "${mark.type}".`);
  }
}

const blocks = ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote',
  'horizontalRule', 'codeBlock', 'table', 'image', 'pageBreak'];
const inline = ['text', 'hardBreak', 'image'];
function integer(n, path, max) {
  if (!Number.isInteger(n) || n < 1 || n > max) invalid(`${path}: expected an integer from 1 to ${max}.`);
  return n;
}

function documentBody(doc, images) {
  if (!record(doc) || doc.type !== 'doc') invalid('Pass a Tiptap editor or the doc returned by editor.getJSON().');
  let total = 0;
  let imageId = 0;
  const assets = {};
  const imageNames = new Map();
  const parts = [];
  function emit(value) {
    total += value.length;
    if (total > 4_000_000) invalid('The prepared Tiptap document is too large.');
    parts.push(value);
  }

  function visit(node, allowed, path, depth, prefix = '') {
    if (!record(node) || !allowed.includes(node.type)) {
      invalid(`${path}: unsupported or misplaced node "${node?.type}".`);
    }
    if (depth > 64) invalid(`${path}: document nesting exceeds 64 levels.`);
    const a = node.attrs ?? {};
    const content = node.content ?? [];
    const marks = node.marks ?? [];
    if (!record(a) || !Array.isArray(content) || !Array.isArray(marks)) invalid(`${path}: invalid node data.`);
    if (node.type !== 'text' && node.text != null) invalid(`${path}: only text nodes can have text.`);
    if (marks.length && !inline.includes(node.type)) invalid(`${path}: expected marks on inline content.`);
    if (['text', 'image', 'hardBreak', 'pageBreak', 'horizontalRule'].includes(node.type) && content.length) {
      invalid(`${path}: unexpected child content on ${node.type}.`);
    }
    function child(i, types, lead = '') {
      visit(content[i], types, `${path}.content[${i}]`, depth + 1, lead);
    }
    function wrap(tag, types, attrs = '', lead = '') {
      emit(`<${tag}${attrs}>`);
      if (lead) emit(lead);
      for (let i = 0; i < content.length; i++) child(i, types);
      emit(`</${tag}>`);
    }
    const endings = [];
    for (let i = 0; i < marks.length; i++) {
      const tag = markTag(marks[i], `${path}.marks[${i}]`);
      emit(`<${tag}>`);
      endings.push(`</${tag.split(' ')[0]}>`);
    }
    switch (node.type) {
      case 'doc':
        if (!content.length) invalid('The Tiptap document has no blocks.');
        for (let i = 0; i < content.length; i++) child(i, blocks);
        break;
      case 'text':
        if (typeof node.text !== 'string') invalid(`${path}: expected a text string.`);
        emit(escape(node.text));
        break;
      case 'hardBreak': emit('<br>'); break;
      case 'horizontalRule': emit('<hr>'); break;
      case 'pageBreak': emit('<div class="fb-page"></div>'); break;
      case 'paragraph':
      case 'heading': {
        const tag = node.type === 'heading' ? 'h' + integer(a.level ?? 1, path, 6) : 'p';
        if (a.textAlign != null && !['left', 'right', 'center', 'justify'].includes(a.textAlign)) {
          invalid(`${path}: unknown paragraph alignment.`);
        }
        wrap(tag, inline, a.textAlign ? ` style="text-align:${a.textAlign}"` : '', prefix || (!content.length ? '<br>' : ''));
        break;
      }
      case 'blockquote': wrap('blockquote', blocks); break;
      case 'codeBlock':
        emit('<pre>');
        wrap('code', ['text']);
        emit('</pre>');
        break;
      case 'bulletList': wrap('ul', ['listItem']); break;
      case 'orderedList': wrap('ol', ['listItem'], ` start="${integer(a.start ?? 1, path, 999999999)}"`); break;
      case 'listItem': wrap('li', blocks); break;
      case 'taskList': wrap('div', ['taskItem'], ' class="fb-tasks"'); break;
      case 'taskItem': {
        if (content[0]?.type !== 'paragraph' || (a.checked != null && typeof a.checked !== 'boolean')) {
          invalid(`${path}: expected a task paragraph and a boolean checked state.`);
        }
        emit('<div class="fb-task">');
        child(0, ['paragraph'], `<span class="fb-check">${a.checked ? '[x]' : '[ ]'}</span> `);
        for (let i = 1; i < content.length; i++) child(i, blocks);
        emit('</div>');
        break;
      }
      case 'table': {
        if (!content.length) invalid(`${path}: expected table rows.`);
        const first = content[0]?.content;
        const header = Array.isArray(first) && first.length && first.every(c => c?.type === 'tableHeader' && (c.attrs?.rowspan ?? 1) === 1);
        emit('<table>');
        if (header) {
          emit('<thead>');
          child(0, ['tableRow']);
          emit('</thead>');
        }
        emit('<tbody>');
        for (let i = header ? 1 : 0; i < content.length; i++) child(i, ['tableRow']);
        emit('</tbody></table>');
        break;
      }
      case 'tableRow': wrap('tr', ['tableCell', 'tableHeader']); break;
      case 'tableHeader':
      case 'tableCell': {
        const cols = integer(a.colspan ?? 1, path, 100);
        const rows = integer(a.rowspan ?? 1, path, 100);
        wrap(node.type === 'tableHeader' ? 'th' : 'td', blocks, ` colspan="${cols}" rowspan="${rows}"`);
        break;
      }
      case 'image': {
        if (typeof a.src !== 'string' || !a.src || !Object.hasOwn(images, a.src)) {
          invalid(`${path}: provide this image in options.images using its exact src as key.`);
        }
        if (!imageNames.has(a.src)) {
          const bytes = images[a.src];
          if (!(bytes instanceof Uint8Array) || !bytes.length) invalid(`${path}: expected image bytes.`);
          const ext = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            ? 'png' : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'jpg' : null;
          if (!ext) invalid(`${path}: expected a PNG or JPEG image.`);
          const name = `editor-${++imageId}.${ext}`;
          imageNames.set(a.src, name);
          assets[name] = bytes;
        }
        if (a.alt != null && typeof a.alt !== 'string') invalid(`${path}: expected image alt text.`);
        emit(`<img src="assets/${imageNames.get(a.src)}" alt="${escape(a.alt ?? '')}">`);
        break;
      }
    }
    for (let i = endings.length - 1; i >= 0; i--) emit(endings[i]);
  }

  visit(doc, ['doc'], 'doc', 0);
  return { html: parts.join(''), assets };
}

/** Read one editor snapshot, without touching its DOM, selection or history. */
export function prepareTiptap(source, options = {}) {
  if (!record(options)) invalid('Pass Tiptap options as an object.');
  const { paper = 'A4', theme = 'field', images = {}, css = '', ...unknown } = options;
  for (const name of Object.keys(unknown)) invalid(`Unknown Tiptap option: ${name}.`);
  if (!record(images)) invalid('Pass a map from image src to PNG or JPEG bytes.');
  if (source?.isDestroyed) invalid('The Tiptap editor is closed.');
  const snapshot = typeof source?.getJSON === 'function' ? source.getJSON() : source;
  return {
    ...documentBody(snapshot, images),
    css: stylesheet(paper, theme, css),
    defaultStyles: false,
  };
}

/** Import the web worker only on an explicit browser download. */
export async function downloadTiptapPdf(source, options = {}) {
  if (!record(options)) invalid('Pass Tiptap download options as an object.');
  const { fileName = 'document.pdf', fonts, previewDpi, maxPages, timeoutMs, signal,
    allowMissingGlyphs, ...layout } = options;
  filename(fileName);
  const initial = prepareTiptap(source, layout);
  const { renderPdf, FullbleedError } = await import('fullbleed/download');
  const result = await renderPdf({ ...initial, fonts, previewDpi, maxPages, timeoutMs, signal, allowMissingGlyphs });
  if (signal?.aborted) throw new FullbleedError('ABORTED', 'PDF rendering was aborted.');
  if (source?.isDestroyed) throw new FullbleedError('DOCUMENT_CHANGED', 'The editor closed while printing.');
  const latest = prepareTiptap(source, layout);
  if (latest.html !== initial.html || latest.css !== initial.css ||
      Object.keys(initial.assets).some(key => initial.assets[key] !== latest.assets[key])) {
    throw new FullbleedError('DOCUMENT_CHANGED', 'The editor changed while printing. Try again.');
  }
  download(result, fileName);
  return result;
}

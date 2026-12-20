// SPDX-License-Identifier: MIT
import { parse } from 'parse5';
import { compileAst } from 'tailwindcss';
import styles from 'tailwindcss/index.css';

// Only the built-in theme and the class names on this document are inputs.
// In particular, never look for a config, plugin or stylesheet on the host.
const sheet = styles + '\n@theme { --font-sans: Inter; --font-serif: "DM Serif Display"; }';
const maxBytes = 4_000_000;
const encoder = new TextEncoder();

function checkSize(html, css) {
  if (html.length + css.length > maxBytes || encoder.encode(html).length + encoder.encode(css).length > maxBytes) {
    throw new RangeError('Tailwind HTML and CSS together must fit in 4,000,000 bytes.');
  }
}

function scan(html) {
  const nodes = [parse(html, { sourceCodeLocationInfo: true })];
  const attrs = new Map(), names = new Set(), used = new Set();
  while (nodes.length) {
    const node = nodes.pop();
    if (node.childNodes) for (const child of node.childNodes) nodes.push(child);
    const location = node.sourceCodeLocation?.attrs?.class;
    if (!location || attrs.has(location.startOffset)) continue;
    const value = node.attrs.find(a => a.name === 'class').value;
    const tokens = value.split(/[\t\n\f\r ]+/).filter(Boolean);
    attrs.set(location.startOffset, { end: location.endOffset, value, tokens });
    for (const name of tokens) {
      used.add(name.toLowerCase());
      // Print has no pointer or viewport state. Only opt into the print variant.
      const base = name.startsWith('print:') ? name.slice(6) : name;
      if (base.split('[', 1)[0].includes(':') || base.includes(']:')) continue;
      if (name.length > 512 || names.size >= 2048 && !names.has(name)) {
        throw new RangeError('Use up to 2,048 distinct Tailwind classes of at most 512 characters each.');
      }
      names.add(name);
    }
  }
  return { attrs, names, used };
}

// The pinned print engine does not resolve escaped class selectors such as
// .print\:hidden and .w-1\/2. Alias those selectors in the compiled AST only.
// Keep authored classes for hand-written styles and avoid existing names.
function selectorPrinter({ names, used }, aliases) {
  let next = 0;
  return selector => selector.replace(/\.((?:\\.|[\w-])+)/g, (raw, encoded) => {
    if (!encoded.includes('\\')) return raw;
    const name = encoded.replace(/\\(.)/g, '$1');
    if (!names.has(name)) return raw;
    if (!aliases.has(name)) {
      let id;
      do { id = 'fb-tw-' + ++next; } while (used.has(id));
      aliases.set(name, id);
    }
    return '.' + aliases.get(name);
  });
}

function stylesheet(nodes, selector) {
  return nodes.map(node => {
    if (node.kind === 'comment') return '/*' + node.value + '*/';
    if (node.kind === 'declaration') {
      return node.property + ': ' + node.value + (node.important ? ' !important;' : ';');
    }
    if (node.kind === 'rule') return selector(node.selector) + ' {\n' + stylesheet(node.nodes, selector) + '\n}';
    if (node.kind !== 'at-rule') throw new Error('Unexpected Tailwind CSS node.');
    const head = node.name + (node.params ? ' ' + node.params : '');
    return head + (node.nodes.length ? ' {\n' + stylesheet(node.nodes, selector) + '\n}' : ';');
  }).join('\n');
}

function addAliases(html, attrs, aliases) {
  if (!aliases.size) return html;
  const parts = [];
  let offset = 0;
  for (const [start, { end, value, tokens }] of [...attrs].sort(([a], [b]) => a - b)) {
    const extra = tokens.map(name => aliases.get(name)).filter(Boolean);
    if (!extra.length) continue;
    const escaped = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    parts.push(html.slice(offset, start), 'class="', escaped, ' ', extra.join(' '), '"');
    offset = end;
  }
  parts.push(html.slice(offset));
  return parts.join('');
}

/** Compile trusted static markup. A fresh compiler prevents one request's classes leaking into the next. */
export async function prepareTailwind(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Pass a document with html.');
  const { html, css = '', ...rest } = options;
  if (typeof html !== 'string' || !html.trim() || typeof css !== 'string') {
    throw new TypeError('Pass nonempty HTML and optional CSS as strings.');
  }
  checkSize(html, css);
  const input = scan(html);
  const compiler = await compileAst([{ kind: 'at-rule', name: '@import', params: '"tailwindcss"', nodes: [] }], {
    loadStylesheet: async id => {
      if (id !== 'tailwindcss') throw new Error('Unexpected stylesheet in the Tailwind distribution.');
      return { content: sheet, path: id, base: '' };
    },
  });
  const aliases = new Map();
  const compiled = stylesheet(compiler.build([...input.names]), selectorPrinter(input, aliases));
  const document = { ...rest, html: addAliases(html, input.attrs, aliases), css: compiled + '\n' + css };
  checkSize(document.html, document.css);
  return document;
}

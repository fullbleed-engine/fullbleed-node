// SPDX-License-Identifier: MIT
import { SaxesParser } from 'saxes';

// Match namespace URIs, not a particular editor's choice of prefixes.
const spaces = new Map();
for (const [alias, path] of Object.entries({
  w: 'wordprocessingml/main', wp: 'drawingml/wordprocessingDrawing',
  a: 'drawingml/main', r: 'officeDocument/relationships',
})) {
  spaces.set('http://schemas.openxmlformats.org/' + path.replace('/', '/2006/'), alias);
  spaces.set('http://purl.oclc.org/ooxml/' + path, alias);
}
spaces.set('http://schemas.openxmlformats.org/package/2006/relationships', 'pkg');
spaces.set('http://schemas.openxmlformats.org/package/2006/content-types', 'ct');
spaces.set('http://schemas.openxmlformats.org/markup-compatibility/2006', 'mc');

function key({ uri, local }) {
  return uri ? (spaces.get(uri) || '?') + ':' + local : local;
}
export const child = (node, tag) => node?.kids.find(n => n.tag === tag);
export const all = (node, tag) => node?.kids.filter(n => n.tag === tag) || [];
export const val = (node, tag) => child(node, tag)?.attrs['w:val'];
export function find(node, name) {
  if (node.tag === name) return node;
  for (const n of node.kids) {
    const match = find(n, name);
    if (match) return match;
  }
}

export function xml(bytes, root, budget) {
  const stack = [{ kids: [] }];
  const parser = new SaxesParser({ xmlns: true });
  const invalid = () => { throw new Error('This Word document contains invalid or unsupported XML. Save a fresh .docx and try again.'); };
  parser.on('error', invalid);
  parser.on('doctype', invalid);
  parser.on('opentag', el => {
    if (stack.length > 64 || --budget.nodes < 0 || Object.keys(el.attributes).length > 128) {
      throw new Error('This document is too complex. Try printing a shorter section.');
    }
    const attrs = Object.create(null);
    for (const a of Object.values(el.attributes)) attrs[key(a)] = a.value;
    const n = { tag: key(el), attrs, kids: [], text: '' };
    stack.at(-1).kids.push(n);
    stack.push(n);
  });
  const text = s => { if (stack.at(-1).tag === 'w:t') stack.at(-1).text += s; };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => stack.pop());
  parser.write(new TextDecoder('utf-8', { fatal: true }).decode(bytes)).close();
  const [node] = stack[0].kids;
  if (node?.tag !== root) invalid();
  return node;
}

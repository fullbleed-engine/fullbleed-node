// SPDX-License-Identifier: MIT
import MarkdownIt from 'markdown-it';
import { documentHtml } from '../examples/markdown/document.mjs';
import { stylesheet } from '../examples/markdown/print.js';
import input from '../src/render-input.cjs';

const { sourceLimit, assetLimit } = input;

function check(condition, message) {
  if (!condition) throw new TypeError(message);
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

// Share the browser editor's conversion and print rules. No path from a document
// is ever opened. The renderer sees only generated names and explicit bytes.
export function prepareMarkdown(source, options = {}) {
  return prepare(source, options);
}

export async function prepareMarkdownWithMath(source, options = {}) {
  const { equations } = await import('../examples/markdown/math/math.mjs');
  return prepare(source, options, equations);
}

function prepare(source, options, equations) {
  check(typeof source === 'string' && source.trim(), 'Supply nonempty Markdown text.');
  check(record(options), 'Expected Markdown options.');
  for (const key of Object.keys(options)) {
    check(['paper', 'theme', 'css', 'font', 'images'].includes(key), 'Unknown Markdown option ' + key + '.');
  }
  const { paper = 'A4', theme = 'field', css = '', font, images = {} } = options;
  check(['A4', 'Letter'].includes(paper), 'Choose A4 or Letter.');
  check(['field', 'studio', 'ink'].includes(theme), 'Choose field, studio or ink.');
  check(typeof css === 'string', 'Expected CSS text.');
  check(record(images), 'Supply a map of image names to bytes.');
  const encoder = new TextEncoder();
  check(encoder.encode(source).length + encoder.encode(css).length <= sourceLimit,
    'Markdown and CSS together exceed ' + sourceLimit + ' bytes.');
  let remaining = assetLimit;
  function bytes(data) {
    check(data instanceof Uint8Array && data.byteLength > 0, 'Supply nonempty image or font bytes.');
    remaining -= data.byteLength;
    check(remaining >= 0, 'Images and font together exceed ' + assetLimit + ' bytes.');
    return data;
  }
  const fonts = [];
  if (font !== undefined) {
    check(record(font) && typeof font.name === 'string' && /\.(ttf|otf)$/i.test(font.name),
      'Supply a body font with a .ttf or .otf name and data.');
    fonts.push({ name: /\.otf$/i.test(font.name) ? 'body.otf' : 'body.ttf', data: bytes(font.data) });
  }
  const pictures = [];
  const seen = new Set();
  const available = new Map();
  for (const [key, value] of Object.entries(images)) {
    const name = key.replace(/^\.\//, '');
    check(/\.(png|jpe?g)$/i.test(name) && !/[\\:\0?#]/.test(name)
      && name.split('/').every(part => part && part !== '.' && part !== '..'),
    'Use relative PNG or JPEG names with forward slashes.');
    check(!seen.has(name), 'Duplicate image name ' + name + '.');
    seen.add(name);
    const path = 'images/' + pictures.length + (/\.png$/i.test(name) ? '.png' : '.jpg');
    pictures.push({ name, path });
    available.set(path, bytes(value));
  }
  const { html, skipped, used } = documentHtml(MarkdownIt, source, pictures, equations);
  const styles = stylesheet(theme, paper, fonts[0]?.name, css);
  check(encoder.encode(html).length + encoder.encode(styles).length <= sourceLimit,
    'Generated HTML and CSS together exceed ' + sourceLimit + ' bytes.');
  const assets = Object.fromEntries(used.map(path => [path, available.get(path)]));
  return { document: { html, css: styles, defaultStyles: false, fonts, assets }, skippedImages: skipped };
}

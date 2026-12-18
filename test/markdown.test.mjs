// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import MarkdownIt from 'markdown-it';
import { prepareMarkdown } from 'fullbleed/markdown';
import { renderPdf } from 'fullbleed';
import { documentHtml } from '../examples/markdown/document.mjs';
import { sample, stylesheet } from '../examples/markdown/print.js';

const require = createRequire(import.meta.url);
const cjs = require('fullbleed/markdown');

test('package and browser editor agree on tables, headings, inline lists and all three themes', () => {
  for (const theme of ['field', 'studio', 'ink']) {
    for (const paper of ['A4', 'Letter']) {
      const css = 'h1 { color: #00aaff; }';
      const options = { theme, paper, css };
      const prepared = prepareMarkdown(sample, options);
      assert.deepEqual(prepared, cjs.prepareMarkdown(sample, options));
      assert.deepEqual(prepared, { document: {
        html: documentHtml(MarkdownIt, sample, []).html,
        css: stylesheet(theme, paper, '', css),
        defaultStyles: false, assets: {}, fonts: [],
      }, skippedImages: 0 });
      assert.match(prepared.document.html, /<table>/);
    }
  }
});

test('supplied image and font bytes render through the ordinary engine', async () => {
  const data = await readFile(new URL('../assets/fonts/Inter-Variable.ttf', import.meta.url));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const { document, skippedImages } = prepareMarkdown(
    '![A](./charts/one%20point.PNG) ![B](charts/one%20point.PNG) ![Other](missing.png)',
    { font: { name: 'An arbitrary font.ttf', data }, images: { 'charts/one point.PNG': png, 'unused.jpg': png } },
  );
  assert.equal(skippedImages, 1);
  assert.deepEqual(document.assets, { 'images/0.png': png });
  assert.equal(document.fonts[0].name, 'body.ttf');
  assert.match(document.css, /@font-face.*assets\/body\.ttf/);
  assert.match(document.html, /alt="A".*alt="B".*\[Other\]/);
  const result = await renderPdf(document);
  assert.equal(result.pages, 1);
  assert.equal(result.pdf.subarray(0, 5).toString(), '%PDF-');
});

test('raw HTML prints as text, links are labels, unmatched and remote images stay inert', () => {
  const { document, skippedImages } = prepareMarkdown([
    '<script>work()</script>', '[Link](https://example.org)', '![Local](private.png)',
    '![<caption>](https://example.org/asset.png)', '![Outside](../plot.png)',
  ].join('\n\n'), { images: { 'plot.png': new Uint8Array([1]) } });
  assert.equal(skippedImages, 3);
  assert.match(document.html, /&lt;script&gt;work\(\)&lt;\/script&gt;/);
  assert.match(document.html, /Link/);
  assert.match(document.html, /\[&lt;caption&gt;\]/);
  assert.doesNotMatch(document.html, /<script|<a |<img|https:|private\.png/);
  assert.deepEqual(document.assets, {});
});

test('reject bad themes, filenames, options, bytes and oversized documents before rendering', () => {
  const sampleByte = new Uint8Array([1]);
  for (const bad of [null, [], { theme: 'constructor' }, { paper: 'B5' }, { css: true }, { url: 'x' },
    { font: { name: 'body.woff', data: sampleByte } }, { font: { name: 'body.ttf' } }, { images: null },
    { images: { './a.png': sampleByte, 'a.png': sampleByte } }, { images: { 'x.jpg': new Uint8Array() } },
    ...['../a.jpg', 'https://example.org/a.png', '/a.png', 'test.svg', 'data:image.png', 'x\\y.jpg']
      .map(name => ({ images: { [name]: sampleByte } }))]) {
    assert.throws(() => prepareMarkdown('test', bad), TypeError);
  }
  assert.throws(() => prepareMarkdown('  '), /nonempty Markdown/);
  assert.throws(() => prepareMarkdown('a'.repeat(4_000_001)), /Markdown and CSS/);
  assert.throws(() => prepareMarkdown('>'.padStart(3_999_997, 'a')), /Generated HTML/);
});

// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import MarkdownIt from 'markdown-it/browser';
import { prepareMarkdown, prepareMarkdownWithMath } from 'fullbleed/markdown';
import { documentHtml } from '../examples/markdown/document.mjs';
import { equations } from '../examples/markdown/math/math.mjs';

const cjs = createRequire(import.meta.url)('fullbleed/markdown');

test('both module formats match the web editor for the complete physics handout', async () => {
  const source = await readFile(new URL('../examples/markdown/math/sample.md', import.meta.url), 'utf8');
  const plain = prepareMarkdown(source);
  assert.match(plain.document.html, /\\frac/);
  assert.doesNotMatch(plain.document.html, /<svg /);
  const [esm, common] = await Promise.all([
    prepareMarkdownWithMath(source), cjs.prepareMarkdownWithMath(source),
  ]);
  assert.deepEqual(esm, common);
  assert.equal(esm.document.css, plain.document.css);
  assert.equal(esm.document.html, documentHtml(MarkdownIt, source, [], equations).html);
  assert.equal(esm.document.html.match(/<svg /g).length, 6);
  assert.equal(esm.document.html.match(/class="equation"/g).length, 2);
  assert.doesNotMatch(esm.document.html, /\\frac|<script|href=/);
  assert.deepEqual(prepareMarkdown(source), plain);
});

test('math keeps print settings, prices, code and explicit local image selection', async () => {
  const options = { paper: 'Letter', theme: 'studio', css: 'p { color: teal }',
    images: { 'data/plot.png': new Uint8Array([1]) } };
  const before = 'Cost $5 or $10. Keep `$x$`.\n\n![Plot](data/plot.png)\n\n![Other](other.jpg)';
  const plain = prepareMarkdown(before, options);
  assert.deepEqual(await prepareMarkdownWithMath(before, options), plain);
  const math = await prepareMarkdownWithMath(before + '\n\n$y$\n\n~~~math\nx^2\n~~~', options);
  assert.equal(math.skippedImages, 1);
  assert.deepEqual(math.document.assets, plain.document.assets);
  assert.equal(math.document.css, plain.document.css);
  assert.equal(math.document.html.match(/<svg /g).length, 2);
  assert.match(math.document.html, /Cost \$5 or \$10\. Keep <code>\$x\$<\/code>/);
});

test('a failed document cannot affect later calls or hide ordinary option validation', async () => {
  await assert.rejects(prepareMarkdownWithMath('First $x$.\n\n$$\\frac{1}$$'), /Equation 2\. Check/);
  await assert.rejects(prepareMarkdownWithMath('$x$ '.repeat(81)), /Equation 81\./);
  await assert.rejects(prepareMarkdownWithMath('$$\\require{html}$$'), /Equation 1\. Check/);
  await assert.rejects(prepareMarkdownWithMath('$x$', { theme: 'unknown' }), /Choose field/);
  await assert.rejects(prepareMarkdownWithMath('x'.repeat(4_000_001)), /Markdown and CSS/);
  assert.match((await cjs.prepareMarkdownWithMath('$x$')).document.html, /<svg /);
});

// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderPdf, createRenderQueue } from 'fullbleed';
import { prepareReact, renderReactPdf } from 'fullbleed/react/server';
import { PdfDownloadButton } from 'fullbleed/react';
import { prepareTailwind } from 'fullbleed/tailwind';

const require = createRequire(import.meta.url);
const input = {
  html: '<p class="bg-[#143656] p-3.5 font-serif text-lg print:text-white">Mira</p>',
  css: '@page { size: 210pt 90pt; margin: 8pt }',
  previewDpi: 72,
};

test('compile actual class attributes, preserving text, entities, other attributes and caller CSS', async () => {
  const html = '<!-- class="font-bold" --><div id="fb-tw-1" CLASS=fb-tw-1 data-class="hidden">' +
    '<script>const s = `class="bg-teal-800"`</script><style>/* class="p-10" */</style>' +
    'class="text-2xl"<span class="print&#58;hidden custom a&amp;b a&quot;b">A &amp; B</span>' +
    "<i class='p-3.5'></i><i class=p-3.5></i></div>";
  const out = await prepareTailwind({ html, css: '.custom { margin: 3pt }' });
  assert.match(out.html, /class="print:hidden custom a&amp;b a&quot;b fb-tw-\d+">A &amp; B/);
  assert(out.html.includes('CLASS=fb-tw-1 data-class="hidden"'));
  assert(!out.css.includes('.fb-tw-1 '));
  assert.match(out.html, /class="p-3\.5 (fb-tw-\d+)"><\/i><i class="p-3\.5 \1"/);
  assert.match(out.css, /@media print [^]*display: none/);
  assert.doesNotMatch(out.css, /\.(?:font-bold|hidden|bg-teal-800|text-2xl|p-10) /);
  assert(out.css.endsWith('.custom { margin: 3pt }'));
});

test('isolated ESM and CommonJS preparation keeps options and never scans an app or previous request', async () => {
  const assets = { 'a.txt': new Uint8Array([65]) };
  const opts = Object.freeze({ ...input, assets, maxPages: 1 });
  const [a, b, c] = await Promise.all([prepareTailwind(opts),
    prepareTailwind({ html: '<div class="italic hover:hidden md:hidden print:md:hidden">x</div>' }),
    require('fullbleed/tailwind').prepareTailwind(opts)]);
  assert.deepEqual(a, c);
  assert.equal(a.assets, assets);
  assert.equal(a.maxPages, 1);
  assert.match(a.css, /#143656/);
  assert.equal(b.css, (await prepareTailwind({ html: '<div class="italic">x</div>' })).css);
  assert(!b.css.includes('#143656'));
  assert.match(b.css, /\.italic /);
  assert.equal(b.html, '<div class="italic hover:hidden md:hidden print:md:hidden">x</div>');
});

test('React, HTML and the render queue use the same styled document', async () => {
  const element = h('p', { className: 'bg-[#143656] p-3.5 font-serif text-lg print:text-white' }, 'Mira');
  const { html, ...options } = input;
  const prepared = await prepareTailwind(input);
  const plain = await renderPdf(input);
  const result = await renderPdf(prepared);
  assert.notDeepEqual(result.previews, plain.previews);
  assert.equal(result.previews[0].readUInt32BE(16), 210);
  assert.equal(result.pages, 1);
  assert.deepEqual(await renderReactPdf(element, { ...options, tailwind: true, isolation: 'process' }), result);
  assert.deepEqual(await renderReactPdf(element, options), plain);
  const queue = createRenderQueue();
  try {
    assert.deepEqual(await queue.renderPdf(await prepareTailwind(prepareReact(element, options))), result);
  } finally { await queue.close(); }
  const button = h(PdfDownloadButton, { targetRef: { current: null }, tailwind: true });
  assert(!renderToStaticMarkup(button).includes('tailwind'));
});

test('reject invalid options and oversized documents before the worker runs', async () => {
  for (const arg of [null, {}, 'x', [], { html: ' ' }, { html: 'x', css: 0 }]) {
    await assert.rejects(prepareTailwind(arg), TypeError);
  }
  await assert.rejects(prepareTailwind({ html: 'ë'.repeat(2_000_001) }), RangeError);
  await assert.rejects(prepareTailwind({ html: 'x', css: '.'.repeat(3_999_999) }), RangeError);
  const many = Array.from({ length: 2049 }, (_, i) => 'p-' + i);
  await assert.rejects(prepareTailwind({ html: '<p class="' + many.join(' ') + '">x</p>' }), RangeError);
  const el = h('p', {}, 'A');
  await assert.rejects(renderReactPdf(el, { tailwind: 1 }), { code: 'INVALID_INPUT' });
  await assert.rejects(renderReactPdf(el, { tailwind: true, css: 123 }), { code: 'INVALID_INPUT' });
  await assert.rejects(renderReactPdf(el, { tailwind: true, signal: AbortSignal.abort() }), { code: 'ABORTED' });
});

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { Document, Paragraph, style, componentStyles } from 'fullbleed/ui';
import { jsx } from 'fullbleed/ui/jsx-runtime';

test('page styles compose declarations and remain authored CSS without component defaults', () => {
  const doc = Document({ includeComponentStyles: false, pageStyle: [
    { size: 'A5', margin: '12mm' }, false, { marginBottom: '18mm' },
    'size: A5 landscape; margin_left: 16mm;',
  ] }, Paragraph('Landscape document'));
  assert.equal(doc.toCss(), '@page { margin: 12mm; margin-bottom: 18mm; size: A5 landscape; margin-left: 16mm; }');
});

test('documents capture mutable page-style maps, arrays and Style instances once', () => {
  const map = { size: 'A5' }, margins = style({ margin: '12mm' });
  const fragments = [map, margins];
  const doc = Document({ pageStyle: fragments, includeComponentStyles: false });
  map.size = 'A3'; margins.merge({ margin: '1mm' }); fragments.push({ size: 'A2' });
  assert.equal(doc.toCss(), '@page { size: A5; margin: 12mm; }');
});

test('document and render styles override pageStyle through the existing cascade', () => {
  const doc = Document({ pageStyle: { size: 'A5', margin: '12mm' },
    styles: { '@page': { margin: '15mm' } } }, Paragraph('Cascade'));
  const expected = componentStyles() + '\n@page { size: A5; margin: 12mm; }\n@page { margin: 15mm; }';
  assert.equal(doc.toCss(), expected);
  const renderer = { renderPdf(input) { assert.equal(this, renderer); return input; } };
  const output = doc.renderPdf(renderer, { defaultStyles: false, dpi: 96, styles: { '@page': { size: 'Letter' } } });
  assert.equal(output.css, expected + '\n@page { size: Letter; }');
  assert.equal(output.html, doc.toHtml());
  assert.equal(output.defaultStyles, false);
  assert.equal(output.dpi, 96);
});

test('styled HTML carries the page rule while unstyled and separate HTML omit it', () => {
  const doc = Document({ pageStyle: { size: 'A5', margin: '12mm' } },
    Paragraph({ className: 'body-copy', style: { color: 'navy' } }, 'Exported document'));
  const styled = doc.toHtml({ includeStyles: true, styles: { '@page': { margin: '20mm' } } });
  assert.match(styled, /<style>[\s\S]*@page \{ size: A5; margin: 12mm; \}[\s\S]*@page \{ margin: 20mm; \}<\/style>/);
  assert.match(styled, /style="color: navy;"/);
  assert.doesNotMatch(doc.toHtml({ includeStyles: false }), /<style|style=|@page/);
  assert.match(doc.toHtml({ includeStyles: false }), /class="body-copy"/);
  assert.doesNotMatch(doc.toHtml(), /<style|@page/);
});

test('omitted or empty pageStyle leaves existing CSS and legacy metadata unchanged', () => {
  const base = { page: 'A5', margin: '3mm', styles: { p: { color: 'navy' } } };
  const original = Document(base, Paragraph('Legacy document'));
  assert.equal(original.toCss(), componentStyles() + '\np { color: navy; }');
  assert.equal(original.page, 'A5');
  assert.equal(original.margin, '3mm');
  for (const pageStyle of [undefined, null, false, '', {}, [], [false, null, {}]]) {
    const doc = Document({ ...base, pageStyle }, Paragraph('Legacy document'));
    assert.equal(doc.toHtml(), original.toHtml());
    assert.equal(doc.toCss(), original.toCss());
    assert.equal(doc.toHtml({ includeStyles: true }), original.toHtml({ includeStyles: true }));
  }
});

test('JSX and CommonJS accept page declarations without starting a renderer', () => {
  const options = { pageStyle: { size: '148mm 210mm', margin: ['10mm', '15mm'] }, includeComponentStyles: false };
  const fromJsx = jsx(Document, { ...options, children: jsx(Paragraph, { children: 'Page options' }) });
  const cjs = createRequire(import.meta.url)('fullbleed/ui');
  assert.equal(fromJsx.toCss(), '@page { size: 148mm 210mm; margin: 10mm 15mm; }');
  assert.equal(fromJsx.toHtml({ includeStyles: true }),
    cjs.Document(options, cjs.Paragraph('Page options')).toHtml({ includeStyles: true }));
});

test('invalid page-style inputs fail during authoring', () => {
  for (const pageStyle of [true, 12, () => ({}), new Map(), { margin: NaN }, { size: {} }, 'size: "A5']) {
    assert.throws(() => Document({ pageStyle }), TypeError);
  }
  const cyclic = []; cyclic.push(cyclic);
  assert.throws(() => Document({ pageStyle: cyclic }), /Cyclic style fragments/);
});

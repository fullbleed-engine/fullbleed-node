// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareQuill, downloadQuillPdf } from 'fullbleed/quill';

const op = (insert, attributes) => ({ insert, attributes });
const nl = a => op('\n', a);
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const ops = [op('One', { bold: true }), op(' & Two'), nl({ header: 2, align: 'right' }),
  op('First\nSecond\n\nLast\n')];

test('a line format on a following newline styles earlier runs, without consuming the next line', () => {
  const before = JSON.stringify(ops);
  const result = prepareQuill({ ops });
  assert.equal(result.html, '<div class="fb-quill"><h2 style="text-align:right"><bdi dir="ltr"><strong>One</strong> &amp; Two</bdi></h2>' +
    '<p>First</p><p>Second</p><p><br></p><p>Last</p></div>');
  assert.equal(result.defaultStyles, false);
  assert.deepEqual(prepareQuill(ops), result);
  assert.deepEqual(prepareQuill({ getContents: () => ({ ops }) }), result);
  assert.equal(JSON.stringify(ops), before);
  assert.equal(prepareQuill([nl()]).html, '<div class="fb-quill"><p><br></p></div>');
});

test('one newline op can finish and format several consecutive paragraphs', () => {
  const html = prepareQuill([op('A'), op('\n\n', { align: 'center' }), op('B\n')]).html;
  assert.match(html, /center"><bdi dir="ltr">A<\/bdi><\/p><p style="text-align:center"><br><\/p><p>B/);
});

test('preserves independent inline styles, custom sizes and escaped text', () => {
  const out = prepareQuill([
    op('<size>', { size: 20, bold: true }), op('normal', { size: '20px' }),
    op('x', { color: '#ffc', background: 'rgb(0, 98, 123)', script: 'sub', font: 'serif' }),
    op('2', { script: 'super', font: 'monospace', size: 'small' }),
    op('go', { link: 'https://example.org/?q=a&b=c', italic: true, strike: true, underline: true }),
    nl(), op('A quote'), nl({ blockquote: true }), op('a < b'), nl({ 'code-block': 'plain' }),
  ], { paper: 'Letter', theme: 'studio', css: 'p { line-height: 2; }' });
  assert.equal(out.html.match(/20px/g).length, 2);
  assert.match(out.html, /<span style="font-size:20px"><strong>&lt;size&gt;<\/strong><\/span><span/);
  assert.match(out.html, /color:#ffc;background-color:rgb\(0, 98, 123\);font-family:DM Serif Display/);
  assert.match(out.html, /<sub>x<\/sub>/);
  assert.match(out.html, /<sup>2<\/sup>/);
  assert.match(out.html, /<a href="https:\/\/example.org\/\?q=a&amp;b=c"><s><u><em>go/);
  assert.match(out.html, /<blockquote>A quote<\/blockquote><pre>a &lt; b<\/pre>/);
  assert.match(out.css, /size: Letter/);
  assert(out.css.endsWith('p { line-height: 2; }'));
});

test('list levels resume after nested bullets, and reset after ordinary paragraphs', () => {
  const list = (type, indent = 0) => [op('item'), nl({ list: type, indent })];
  const out = prepareQuill([...list('ordered'), ...list('ordered', 1), ...list('bullet', 2),
    ...list('ordered', 1), ...list('ordered'), ...list('checked'), ...list('unchecked'), nl(), ...list('ordered')]);
  assert.deepEqual([...out.html.matchAll(/class="fb-check">([^<]+)/g)].map(x => x[1]),
    ['1.', '1.', '•', '2.', '2.', '[x]', '[ ]', '1.']);
  assert.match(out.html, /margin-left:32pt/);
});

test('exact image keys, embedded images, dimensions, deduplication and independent bytes', () => {
  const src = 'https://example.org/picture.jpg';
  const original = Buffer.from(png, 'base64');
  const out = prepareQuill([op({ image: src }, { width: '20', height: 42, alt: '"&' }),
    op({ image: src }), op({ image: 'data:image/png;base64,' + png }), nl()], { images: { [src]: original } });
  assert.deepEqual(Object.keys(out.assets), ['quill-1.png', 'quill-2.png']);
  assert(!out.html.includes(src));
  assert.match(out.html, /assets\/quill-1.png" alt="&quot;&amp;" width="20" height="42"/);
  original[0] = 0;
  assert.equal(out.assets['quill-1.png'][0], 137);
  assert.deepEqual(out.assets['quill-2.png'], out.assets['quill-1.png']);
});

test('reject incomplete patches, unsupported content, arbitrary styles and implicit image loading', () => {
  for (const source of [null, {}, [], [op('missing LF')], [{ delete: 1 }], [{ retain: 1 }, nl()],
    [{ insert: 'Hello\n', delete: 1 }], [op('unfinished\nend')], [op({ video: 'clip' }), nl()],
    [op({ image: 'logo.png' }), nl()], [op({ image: '__proto__' }), nl()], [op({ image: 'data:image/png;base64,***' }), nl()],
    [op('hi', { bold: 1 }), nl()], [op('bad', { align: 'right' }), nl()], [nl({ header: 9 })],
    [nl({ indent: -1 })], [nl({ header: 2, list: 'ordered' })], [nl({ align: 'left;display:none' })],
    [nl({ list: 'unchecked" onclick="evil' })], [op('x', { color: '#000;position:fixed' }), nl()],
    [op('x', { background: 'rgb(300,0,0)' }), nl()], [op('x', { size: 'url(https://example.org)' }), nl()],
    [op('x', { link: 'javascript:void(0)' }), nl()], [op('x', { xyz: true }), nl()]]) {
    assert.throws(() => prepareQuill(source), TypeError);
  }
  assert.throws(() => prepareQuill([nl(), { delete: 2 }]), /ops\[1\].*getContents/);
  assert.throws(() => prepareQuill([op('\n'.repeat(10001))]), /lines/);
  assert.throws(() => prepareQuill(Array(10001).fill(nl())), /operations/);
  assert.throws(() => prepareQuill([op({ image: 'ref' }), nl()], { images: { ref: new Uint8Array(8388609) } }), /8 MiB/);
  assert.throws(() => prepareQuill(ops, { theme: 'toString' }), /theme/);
  assert.throws(() => prepareQuill(ops, { option: 1 }), /Unknown/);
});

test('validate before importing browser code', async () => {
  await assert.rejects(downloadQuillPdf(ops, { fileName: '../draft.pdf' }), /filename/);
  await assert.rejects(downloadQuillPdf([{ retain: 2 }]), /getContents/);
});

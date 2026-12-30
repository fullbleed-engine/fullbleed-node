// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { prepareTiptap, downloadTiptapPdf } from 'fullbleed/tiptap';

const doc = (...content) => ({ type: 'doc', content });
const node = (type, ...content) => ({ type, content });
const text = (text, ...marks) => ({ type: 'text', text, marks });
const p = (...children) => node('paragraph', ...children);
const mark = (type, attrs) => ({ type, attrs });
const draft = doc({ ...node('heading', text('Spring <sale>')), attrs: { level: 2 } }, p(text('Price & stock')));

test('a saved draft and live editor print the same input, without a Tiptap or DOM dependency', () => {
  const before = structuredClone(draft);
  const cjs = createRequire(import.meta.url)('fullbleed/tiptap');
  const editor = { getJSON: () => draft, getHTML() { assert.fail('do not serialize the live DOM'); } };
  const print = prepareTiptap(editor);
  assert.equal(print.html, '<h2>Spring &lt;sale&gt;</h2><p>Price &amp; stock</p>');
  assert.deepEqual(cjs.prepareTiptap(draft), print);
  assert.equal(print.defaultStyles, false);
  assert.match(print.css, /size: A4/);
  assert.deepEqual(draft, before);
  const css = 'h2 { color: navy }';
  const sheet = prepareTiptap(draft, { paper: 'Letter', theme: 'studio', css }).css;
  assert.ok(sheet.includes('size: Letter') && sheet.endsWith(css));
  assert.notEqual(prepareTiptap(draft, { theme: 'ink' }).css, print.css);
});

test('formatted text, paragraphs, quoted code and inline breaks retain their order', () => {
  const title = { ...p(text('One', mark('bold'), mark('italic')), { type: 'hardBreak' },
    text('Two', mark('highlight', { color: '#Dab' }))), attrs: { textAlign: 'center' } };
  const marks = ['underline', 'strike', 'code', 'subscript', 'superscript'].map(t => mark(t));
  const print = prepareTiptap(doc(title, p(text('A', ...marks)), p(), node('horizontalRule'),
    node('blockquote', p(text('said "yes"'))), node('codeBlock', text('a < b\nb > a'))));
  assert.ok(print.html.includes('<p style="text-align:center"><strong><em>One</em></strong><br><mark style="background-color:#Dab">Two</mark></p>'));
  assert.ok(print.html.includes('<u><s><code><sub><sup>A</sup></sub></code></s></u>'));
  assert.ok(print.html.endsWith('<p><br></p><hr><blockquote><p>said &quot;yes&quot;</p></blockquote><pre><code>a &lt; b\nb &gt; a</code></pre>'));
});

test('nested lists, tasks, page breaks, header rows and spans use print markup', () => {
  const list = { ...node('orderedList', node('listItem', p(text('a')), node('bulletList', node('listItem', p(text('b')))))), attrs: { start: 5 } };
  const tasks = node('taskList', { ...node('taskItem', p(text('packed'))), attrs: { checked: true } }, node('taskItem', p(text('open'))));
  const head = node('tableRow', { ...node('tableHeader', p(text('Stops'))), attrs: { colspan: 2 } });
  const row = node('tableRow', node('tableCell', p(text('North'))), node('tableCell', p(text('South'))));
  const { html } = prepareTiptap(doc(list, tasks, node('pageBreak'), node('table', head, row)));
  assert.ok(html.includes('<ol start="5"><li><p>a</p><ul><li><p>b</p></li></ul></li></ol>'));
  assert.match(html, /\[x\].*packed.*\[ \].*open/);
  assert.match(html, /fb-page.*<thead><tr><th colspan="2" rowspan="1">.*Stops.*<tbody>.*North.*South/);
  assert.ok(!prepareTiptap(doc(node('table', row))).html.includes('<thead>'));
});

test('image sources are keys only, and repeated pictures use one asset', () => {
  const src = 'https://example.org/pic?key=local';
  const pic = { type: 'image', attrs: { src, alt: 'Daffodil & "fern"' } };
  const data = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRzUAAAAASUVORK5CYII=', 'base64'));
  const { html, assets } = prepareTiptap(doc(pic, p(pic)), { images: { [src]: data, unrelated: data } });
  assert.equal(html.match(/assets\/editor-1.png/g).length, 2);
  assert.ok(!html.includes('example.org') && html.includes('Daffodil &amp; &quot;fern&quot;'));
  assert.deepEqual(assets, { 'editor-1.png': data });
  assert.throws(() => prepareTiptap(doc(pic)), /doc.content\[0\].*images/);
  assert.throws(() => prepareTiptap(doc(pic), { images: { [src]: Uint8Array.of(1) } }), /PNG or JPEG/);
});

test('link and color attributes cannot become additional markup or CSS declarations', () => {
  const link = href => doc(p(text('go', mark('link', { href }))));
  assert.match(prepareTiptap(link('https://example.org/?a=1&b=2')).html, /a=1&amp;b=2/);
  assert.throws(() => prepareTiptap(link('javascript:void(0)')), /doc.content\[0\].*marks\[0\].*link/);
  const styled = color => doc(p(text('ink', mark('textStyle', { color, backgroundColor: '#fff' }))));
  assert.match(prepareTiptap(styled('rgb(4, 8, 16)')).html, /color:rgb\(4, 8, 16\);background-color:#fff/);
  assert.throws(() => prepareTiptap(styled('red;display:none')), /color/);
  assert.throws(() => prepareTiptap(doc({ ...p(), attrs: { textAlign: 'left;color:red' } })), /alignment/);
});

test('unsupported content is identified before rendering, never silently dropped', async () => {
  assert.throws(() => prepareTiptap({ isDestroyed: true, getJSON: () => draft }), /closed/);
  assert.throws(() => prepareTiptap('<p>hello</p>'), /editor/);
  assert.throws(() => prepareTiptap(doc(node('callout'))), /doc.content\[0\].*callout/);
  assert.throws(() => prepareTiptap(doc(p(text('a', mark('comment'))))), /doc.content\[0\].content\[0\].marks\[0\].*comment/);
  assert.throws(() => prepareTiptap(doc(node('image', p(text('lost'))))), /unexpected child/);
  assert.throws(() => prepareTiptap(doc({ type: 'heading', attrs: { level: '1' } })), /integer/);
  assert.throws(() => prepareTiptap(doc({ type: 'paragraph', content: 5 })), /invalid node data/);
  const cyclic = node('blockquote');
  cyclic.content.push(cyclic);
  assert.throws(() => prepareTiptap(doc(cyclic)), /nesting/);
  for (const options of [{ paper: 'A3' }, { theme: 'constructor' }, { html: '<h1>' }, { fonts: [] }]) {
    assert.throws(() => prepareTiptap(draft, options), TypeError);
  }
  await assert.rejects(downloadTiptapPdf(draft, { fileName: '../bad.pdf' }), /filename/);
  await assert.rejects(downloadTiptapPdf(draft), error => error.code === 'UNSUPPORTED_BROWSER');
});

// SPDX-License-Identifier: MIT
// Run in the packed installation. No Tiptap package or DOM is present.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { prepareTiptap } from 'fullbleed/tiptap';

const line = (text, marks = []) => ({ type: 'text', text, marks });
const p = text => ({ type: 'paragraph', content: [line(text)] });
const h = (text, level = 1) => ({ type: 'heading', attrs: { level }, content: [line(text)] });
const task = (text, checked) => ({ type: 'taskItem', attrs: { checked }, content: [p(text)] });
const row = (values, type) => ({
  type: 'tableRow', content: values.map(text => ({ type, content: [p(text)] })),
});
const content = [
  h('The night garden'),
  { type: 'paragraph', content: [
    line('May 14', [{ type: 'bold' }]), line('   /   '), line('West greenhouse', [{ type: 'italic' }]),
    { type: 'hardBreak' }, line('Visitor notes', [{ type: 'link', attrs: { href: 'https://example.org/garden' } }]),
  ] },
  { type: 'blockquote', content: [p('Leave the garden lights off until the first visitors arrive.')] },
  h('Doors and tours', 2),
  { type: 'table', content: [
    row(['Time', 'Activity', 'Host'], 'tableHeader'),
    row(['18:30', 'Open west gate', 'Lin'], 'tableCell'),
    row(['19:45', 'Orchid walk', 'Sam'], 'tableCell'),
  ] },
  h('Before opening', 2),
  { type: 'taskList', content: [task('Mark the route', true), task('Set out lanterns', false)] },
  { type: 'pageBreak' },
  h('Closing checklist'),
  { type: 'orderedList', attrs: { start: 3 }, content: ['Count lanterns', 'Return keys'].map(text => ({
    type: 'listItem', content: [p(text)],
  })) },
  { type: 'codeBlock', content: [line('event = "garden"\nvisitors < 80')] },
  { type: 'paragraph', content: [line('Meet at the west gate.', [{ type: 'highlight' }])] },
];
const draft = { type: 'doc', content };
const prepared = prepareTiptap({ getJSON: () => draft });
const cjs = createRequire(import.meta.url)('fullbleed/tiptap');
assert.deepEqual(cjs.prepareTiptap(draft), prepared);
assert.throws(() => prepareTiptap({ type: 'doc', content: [{ type: 'poll' }] }), /unsupported.*poll/);
const options = { previewDpi: 96, maxPages: 2 };
const result = await renderPdf({ ...prepared, ...options });
assert.equal(result.pages, 2);
assert.equal(result.previews.length, 2);
assert.equal(result.missingGlyphs, 0);
const hash = data => createHash('sha256').update(data).digest('hex');
assert.equal(hash((await renderPdf(cjs.prepareTiptap(draft))).pdf), hash(result.pdf));
await writeFile('editor.pdf', result.pdf);
for (const [i, bytes] of result.previews.entries()) await writeFile(`editor-${i + 1}.png`, bytes);
console.log(JSON.stringify({ pdf: hash(result.pdf), previews: result.previews.map(hash) }));

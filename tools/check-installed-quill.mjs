// SPDX-License-Identifier: MIT
// The tarball must render saved Deltas in Node with no DOM or Quill installation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { renderPdf } from 'fullbleed';
import { prepareQuill } from 'fullbleed/quill';

const op = (insert, attributes) => ({ insert, attributes });
const line = attrs => op('\n', attrs);
const draft = { ops: [
  op('Saturday studio'), line({ header: 1 }),
  op('Session ', { bold: true, size: 20 }), op('04', { size: 20 }), line({ align: 'right' }),
  op('Paper planets', { bold: true }), op(' / Family workshop\n'),
  op('Bring coloured paper'), line({ list: 'bullet' }),
  op('Trace a circle'), line({ list: 'ordered' }),
  op('Cut along the line'), line({ list: 'ordered' }),
  op('Keep the scraps for stars.'), line({ blockquote: true }),
  op('Print desk'), line({ header: 2 }),
  op('Paper ready'), line({ list: 'checked' }),
  op('Count copies'), line({ list: 'unchecked' }),
  op('Use < 20 sheets', { color: '#812006' }), line(),
] };
const require = createRequire(import.meta.url);
const cjs = require('fullbleed/quill');
const options = { paper: 'Letter', theme: 'studio', css: 'h2 { break-before: page }' };
const job = prepareQuill({ getContents: () => draft }, options);
assert.deepEqual(job, cjs.prepareQuill(draft.ops, options));
assert.throws(() => prepareQuill([{ retain: 1 }]), /getContents/);
const result = await renderPdf({ ...job, previewDpi: 96, maxPages: 2 });
assert.equal(result.pages, 2);
assert.equal(result.previews.length, 2);
assert.equal(result.missingGlyphs, 0);
const hash = data => createHash('sha256').update(data).digest('hex');
assert.equal(hash((await renderPdf(cjs.prepareQuill(draft, options))).pdf), hash(result.pdf));
await writeFile('quill.pdf', result.pdf);
for (const [i, data] of result.previews.entries()) await writeFile(`quill-${i + 1}.png`, data);
console.log(JSON.stringify({ pdf: hash(result.pdf), previews: result.previews.map(hash) }));

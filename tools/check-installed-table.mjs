// SPDX-License-Identifier: MIT
// Run from the isolated installation with only the packed library available.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { writeSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createRenderQueue, renderTablePdf, renderPdf } from 'fullbleed';
import { prepareTable } from 'fullbleed/table';

// The parent captures stderr even when a child exits before its JSON report.
const progress = step => writeSync(2, 'table: ' + step + '\n');
progress('imports loaded');
const rows = Array.from({ length: 43 }, (_, i) => ({
  code: 'HC-' + (4100 + i), product: ['Maple stand', 'Trays', 'Linen apron'][i % 3],
  units: i + 7, cents: (i % 7 + 4) * 125, slot: 'D' + (200 + i),
  order: 'SO-' + (2000 + i), carrier: ['Coast', 'Roan', 'Harbor'][i % 3],
  privateCost: 'INTERNAL-COST',
}));
const options = {
  title: 'Dispatch ledger',
  subtitle: 'Harbor Supply Co.   /   North warehouse   /   April 2026',
  columnsPerPage: 4,
  columns: [
    { key: 'code', header: 'Item' }, { key: 'product', header: 'Product' },
    { key: 'units', header: 'Units', align: 'right' },
    { header: 'Value', align: 'right', value: row => '$' + (row.units * row.cents / 100).toFixed(2) },
    { key: 'slot', header: 'Bay' }, { key: 'order', header: 'Order' },
    { key: 'carrier', header: 'Carrier' },
  ],
};
const hash = data => createHash('sha256').update(data).digest('hex');
const require = createRequire(import.meta.url);
const input = prepareTable(rows, options);
assert.deepEqual(input, require('fullbleed/table').prepareTable(rows, options));
assert(!input.html.includes('INTERNAL-COST'));
progress('input checked');
const result = await renderTablePdf(rows, { ...options, previewDpi: 72 });
assert.equal(result.missingGlyphs, 0);
assert.equal(result.pages, 4);
assert.equal(result.pages, result.previews.length);
progress('four previews checked');
// Two Linux runs stopped between the preview check and the second PDF
// comparison. Record what this process observed without logging row data
// or changing the worker's error handling. See issue #7.
const changed = rows.map(row => ({ ...row, privateCost: 'DIFFERENT' }));
const previewHash = hash(result.pdf);
progress('preview PDF hashed');
const common = require('fullbleed');
progress('CommonJS entry loaded');
function observe(worker) {
  progress('CommonJS worker created');
  worker.once('online', () => progress('CommonJS worker online'));
  worker.once('message', () => progress('CommonJS worker replied'));
  worker.once('exit', code => progress('CommonJS worker exited ' + code));
}
process.once('worker', observe);
try {
  const pending = common.renderTablePdf(changed, options);
  progress('CommonJS render submitted');
  const plain = await pending;
  progress('CommonJS render resolved');
  assert.equal(previewHash, hash(plain.pdf));
} finally {
  process.off('worker', observe);
}
progress('CommonJS PDF matched');
assert.equal(hash(result.pdf), hash((await renderPdf(input)).pdf));
progress('direct PDF matched');
// Exercise the same preview → PDF transition with one child per job.
// A changed private column must still be absent from both outputs.
const queue = createRenderQueue({ concurrency: 1, maxQueue: 1, isolation: 'process' });
try {
  const [preview, plain] = await Promise.all([
    queue.renderTablePdf(rows, { ...options, previewDpi: 72 }),
    queue.renderTablePdf(changed, options),
  ]);
  assert.equal(hash(preview.pdf), hash(result.pdf));
  assert.deepEqual(preview.previews.map(hash), result.previews.map(hash));
  assert.equal(hash(plain.pdf), hash(result.pdf));
  assert.equal(plain.previews.length, 0);
  assert.equal(queue.activeCount + queue.pendingCount, 0);
} finally {
  await queue.close();
}
progress('process queue PDF and four previews matched');
await writeFile('table.pdf', result.pdf);
for (const [i, page] of result.previews.entries()) await writeFile('table-' + (i + 1) + '.png', page);
progress('files written');
console.log(JSON.stringify({ pdf: hash(result.pdf), previews: result.previews.map(hash) }));

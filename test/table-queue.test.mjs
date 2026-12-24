// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess } from 'node:child_process';
import { createRenderQueue, FullbleedError, renderTablePdf } from 'fullbleed';
import { batchShort } from './batch-fixtures.mjs';

const code = expected => error => error instanceof FullbleedError && error.code === expected;
const input = { html: '<p>Hello from the queue</p>' };
const data = [{ item: 'Pencils' }, { item: 'Erasers' }];
const config = { columns: ['item'], title: 'Stock' };

function observe(t, first) {
  const active = new Set();
  const spawn = ChildProcess.prototype.spawn;
  let children = 0, workers = 0, peak = 0;
  const onWorker = () => workers++;
  process.on('worker', onWorker);
  ChildProcess.prototype.spawn = function (options) {
    children++;
    active.add(this);
    peak = Math.max(peak, active.size);
    this.once('exit', () => active.delete(this));
    this.once('close', () => active.delete(this));
    const result = spawn.call(this, options);
    if (children === 1 && first) this.once('spawn', () => first(this));
    return result;
  };
  t.after(() => {
    ChildProcess.prototype.spawn = spawn;
    process.off('worker', onWorker);
    for (const child of active) child.kill('SIGKILL');
  });
  return () => ({ children, active: active.size, peak, workers });
}

test('a process queue recovers from a lost table child before starting an HTML job and a batch', async t => {
  const counts = observe(t, child => child.kill('SIGKILL'));
  const settings = { concurrency: 1, maxQueue: 2, isolation: 'process' };
  const queue = createRenderQueue(settings);
  t.after(() => queue.close());
  settings.isolation = 'worker';
  assert.equal(queue.isolation, 'process');
  assert.throws(() => { queue.isolation = 'worker'; }, TypeError);

  const failed = assert.rejects(queue.renderTablePdf(data, config),
    error => code('PROCESS_FAILED')(error) && ('exitCode' in error) && ('signal' in error));
  const html = queue.renderPdf({ ...input, isolation: undefined });
  const batch = queue.renderPdfBatch({ ...batchShort, layout: 'fixed' });
  assert.equal(queue.activeCount, 1);
  assert.equal(queue.pendingCount, 2);
  const [, single, notices] = await Promise.all([failed, html, batch]);
  assert.equal(single.pages, 1);
  assert.deepEqual(notices.records.map(row => row.pageOffset), [0, 1]);
  assert.deepEqual(counts(), { children: 3, active: 0, peak: 1, workers: 0 });
  assert.equal(queue.activeCount + queue.pendingCount, 0);
});

test('a queued table snapshots selected fields once and produces the direct PDF and preview', async t => {
  const expected = await renderTablePdf(data, { ...config, previewDpi: 72 });
  const counts = observe(t);
  const queue = createRenderQueue({ isolation: 'process' });
  t.after(() => queue.close());
  const first = queue.renderPdf(input);
  const rows = data.map(row => ({ ...row, get privateCost() { throw new Error('Private data'); } }));
  let reads = 0;
  const options = {
    ...config, isolation: 'process', previewDpi: 72,
    columns: [{ header: 'item', value: row => { reads++; return row.item; } }],
  };
  const pending = queue.renderTablePdf(rows, options);
  assert.equal(queue.pendingCount, 1);
  assert.equal(reads, rows.length);
  rows[0].item = 'Changed';
  options.title = 'Updated stock';
  options.columns.length = 0;
  await first;
  assert.deepEqual(await pending, expected);
  assert.equal(reads, 2);
  assert.deepEqual(counts(), { children: 2, active: 0, peak: 1, workers: 0 });
});

test('a fixed queue rejects conflicting modes on every entry point before starting work', async t => {
  const counts = observe(t);
  for (const isolation of [null, false, '', 'thread', 1, {}]) {
    assert.throws(() => createRenderQueue({ isolation }), code('INVALID_INPUT'));
  }
  for (const isolation of ['worker', 'process']) {
    const queue = createRenderQueue({ isolation });
    const override = { isolation: isolation === 'worker' ? 'process' : 'worker' };
    await assert.rejects(queue.renderPdf({ ...input, ...override }), code('INVALID_INPUT'));
    await assert.rejects(queue.renderPdfBatch({ ...batchShort, ...override }), code('INVALID_INPUT'));
    await assert.rejects(queue.renderTablePdf(data, { ...config, ...override }), code('INVALID_INPUT'));
    assert.equal(queue.activeCount + queue.pendingCount, 0);
    await queue.close();
  }
  assert.deepEqual(counts(), { children: 0, active: 0, peak: 0, workers: 0 });
});

test('full and closed queues reject before looking at rows or table options', async () => {
  const queue = createRenderQueue({ maxQueue: 0 });
  assert.equal(queue.isolation, undefined);
  let reads = 0;
  const source = [{ get item() { reads++; return 'x'; } }];
  const options = { get columns() { reads++; return ['item']; } };
  const closing = assert.rejects(queue.renderPdf(input), code('QUEUE_CLOSED'));
  await assert.rejects(queue.renderTablePdf(source, options), code('QUEUE_FULL'));
  await queue.close();
  await closing;
  await assert.rejects(queue.renderTablePdf(source, options), code('QUEUE_CLOSED'));
  assert.equal(reads, 0);
});

test('table selectors share the deadline and cannot bypass capacity checks by re-entry', async t => {
  const counts = observe(t);
  const queue = createRenderQueue({ maxQueue: 0 });
  let nested;
  const options = fn => ({ columns: [{ header: 'Item', value: fn }] });
  await assert.rejects(queue.renderTablePdf([data[0]], options(row => {
    nested = queue.renderPdf(input);
    return row.item;
  })), code('QUEUE_FULL'));
  assert.equal((await nested).pages, 1);
  await queue.close();

  const second = createRenderQueue({ isolation: 'process' });
  const clock = Date.now;
  let time = clock();
  try {
    Date.now = () => time;
    await assert.rejects(second.renderTablePdf(data, { timeoutMs: 20, ...options(row => {
      time += 15;
      return row.item;
    }) }), code('TIMEOUT'));
  } finally {
    Date.now = clock;
    await second.close();
  }
  assert.deepEqual(counts(), { children: 0, active: 0, peak: 0, workers: 1 });
});

test('invalid input, aborted tables and selector failures leave the slot reusable', async t => {
  const counts = observe(t);
  const queue = createRenderQueue();
  t.after(() => queue.close());
  await assert.rejects(queue.renderTablePdf(data, {}), code('INVALID_INPUT'));
  await assert.rejects(queue.renderTablePdf(data, { ...config, signal: AbortSignal.abort() }), code('ABORTED'));
  await assert.rejects(queue.renderTablePdf(data, {
    columns: [{ header: 'Item', value: () => { throw new Error('Cell failed'); } }],
  }), code('INVALID_INPUT'));
  assert.equal(queue.activeCount + queue.pendingCount, 0);
  const single = await queue.renderTablePdf(data, { ...config, isolation: 'process' });
  assert.equal(single.pages, 1);
  assert.deepEqual(counts(), { children: 1, active: 0, peak: 1, workers: 0 });
});

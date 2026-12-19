// SPDX-License-Identifier: MIT
// Run as a preload in one isolated test process. Its real workers inherit
// this module, so the package code and the PDF/preview payload stay intact.
const { isMainThread, workerData } = require('node:worker_threads');

if (!isMainThread) {
  if (workerData.html.includes('early-throw')) throw new Error('Worker startup failed');
  if (workerData.html.includes('late-throw')) process.once('beforeExit', () => { throw null; });
  if (workerData.html.includes('no-reply')) process.exit(0);
  if (workerData.html.includes('bad-exit')) process.once('beforeExit', () => process.exit(17));
  if (workerData.html.includes('hold-open')) setInterval(() => {}, 1000);
} else if (!process.send) {
  // The forked render child has its own entry point. Only the standalone
  // preload harness should register node:test cases.
  const assert = require('node:assert/strict');
  const { renderPdf, FullbleedError } = require('fullbleed');
  const { test } = require('node:test');

  test('check the terminal status after receiving a real PDF', async () => {
    const replies = [];
    const exits = [];
    const controller = new AbortController();
    process.on('worker', worker => {
      worker.once('message', message => {
        assert.equal(message.ok, true);
        assert.equal(Buffer.from(message.pdf.subarray(0, 5)).toString(), '%PDF-');
        replies.push(message.previews.length);
        if (replies.length === 2) setImmediate(() => controller.abort());
      });
      worker.once('exit', code => exits.push(code));
    });
    const code = name => error => error instanceof FullbleedError && error.code === name;
    const exitFailure = expected => error => {
      assert(code('WORKER_FAILED')(error));
      assert.equal(error.exitCode, expected);
      assert.equal(error.signal, undefined);
      return true;
    };
    await assert.rejects(renderPdf({ html: '<p>bad-exit</p>', previewDpi: 72 }), exitFailure(17));
    await assert.rejects(renderPdf({ html: '<p>no-reply</p>' }), exitFailure(0));
    assert.deepEqual(exits, [17, 0]);
    assert.deepEqual(replies, [1]);
    await assert.rejects(renderPdf({ html: '<p>hold-open</p>', signal: controller.signal }), error => {
      assert.equal(error.exitCode, undefined);
      return code('ABORTED')(error);
    });
    assert.equal(exits.length, 3);
    await assert.rejects(renderPdf({ html: '<p>late-throw</p>' }), error => {
      assert.equal(error.cause, null);
      assert(error.message.length > 0);
      return exitFailure(1)(error);
    });
    await assert.rejects(renderPdf({ html: '<p>early-throw</p>' }), error => {
      assert.equal(error.message, 'Worker startup failed');
      assert(error.cause instanceof Error);
      return exitFailure(1)(error);
    });
    assert.deepEqual(exits.slice(3), [1, 1]);
    const result = await renderPdf({ html: '<p>recovery</p>' });
    assert.equal(result.pages, 1);
    assert.deepEqual(replies, [1, 0, 0, 0]);
    assert.equal(exits[5], 0);
  });
}

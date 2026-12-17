// SPDX-License-Identifier: MIT
// Run as a preload in one isolated test process. Its real workers inherit
// this module, so the package code and the PDF/preview payload stay intact.
const { isMainThread, workerData } = require('node:worker_threads');

if (!isMainThread) {
  if (workerData.html.includes('bad-exit')) process.once('beforeExit', () => process.exit(17));
  if (workerData.html.includes('hold-open')) setInterval(() => {}, 1000);
} else {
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
    await assert.rejects(renderPdf({ html: '<p>bad-exit</p>', previewDpi: 72 }), code('WORKER_FAILED'));
    assert.deepEqual(exits, [17]);
    await assert.rejects(renderPdf({ html: '<p>hold-open</p>', signal: controller.signal }), code('ABORTED'));
    assert.equal(exits.length, 2);
    const result = await renderPdf({ html: '<p>recovery</p>' });
    assert.equal(result.pages, 1);
    assert.deepEqual(replies, [1, 0, 0]);
    assert.equal(exits[2], 0);
  });
}

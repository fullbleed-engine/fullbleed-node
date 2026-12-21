// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { checkProcess } from '../tools/pack-process.mjs';

function failure(result, fallback) {
  let error;
  try {
    checkProcess('table', result, fallback);
  } catch (caught) {
    error = caught;
  }
  assert(error instanceof Error);
  const [header, ...lines] = error.message.split('\n');
  const details = JSON.parse(header);
  assert.equal(details.step, 'table');
  assert.equal(details.node, process.version);
  assert.equal(details.platform, process.platform);
  return { ...details, lines, cause: error.cause };
}

test('installed checks retain the last step and a numeric exit without guessing a signal', () => {
  const result = spawnSync(process.execPath, ['-e', 'console.error("previews complete"); process.exitCode = 139']);
  const record = failure(result);
  assert.equal(record.status, 139);
  assert.equal(record.signal, null);
  assert.equal(record.error, null);
  assert.deepEqual(record.lines, ['previews complete']);
});

test('a signal-only result retains its signal even with empty stderr', () => {
  const record = failure({ status: null, signal: 'SIGTERM', stderr: '' });
  assert.equal(record.status, null);
  assert.equal(record.signal, 'SIGTERM');
  assert.equal(record.error, null);
});

test('a spawn error survives alongside a termination signal or a zero exit', () => {
  const error = Object.assign(new Error('spawn timeout'), { code: 'ETIMEDOUT' });
  for (const status of [null, 0]) {
    const record = failure({ status, signal: status === null ? 'SIGTERM' : null, error }, 'test output');
    assert.equal(record.error, 'ETIMEDOUT');
    assert.equal(record.cause, error);
    assert.deepEqual(record.lines, ['spawn timeout', 'test output']);
  }
  checkProcess('table', { status: 0, signal: null, stderr: 'completed' });
});

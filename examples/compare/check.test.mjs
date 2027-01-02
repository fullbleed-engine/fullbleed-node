// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderPdf } from 'fullbleed';
import { samples } from './sample.mjs';
import { check } from './check.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'fullbleed-compare-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('CLI separates matches, differences and errors and preserves existing reports', async t => {
  const dir = await temporary(t);
  await samples(dir);
  const a = join(dir, 'original.pdf'), b = join(dir, 'insert.pdf'), c = join(dir, 'revision.pdf');
  const out = join(dir, 'review files');
  function run(expected, ...args) {
    const child = spawnSync(process.execPath, ['check.mjs', ...args], { encoding: 'utf8', timeout: 45000 });
    assert.equal(child.status, expected, child.error?.message || child.stderr || child.stdout);
    return child.stdout;
  }
  assert.match(run(0, a, a), /0 of 3/);
  assert.match(run(1, a, b, '--out', out), /1 added/);
  const read = () => readFile(join(out, 'comparison.pdf'));
  const pdf = await read();
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const data = JSON.parse(await readFile(join(out, 'comparison.json')));
  assert.deepEqual(data.pages.map(p => p.status), ['Same', 'Added', 'Same', 'Same']);
  assert.equal(data.pages[2].revisionPage, 3);
  const reversed = await check([b, c]);
  assert.deepEqual(reversed.pages.map(p => p.status), ['Changed', 'Removed', 'Same', 'Changed']);
  assert.equal(reversed.pages[3].originalPage, 4);
  assert.equal(reversed.pages[3].revisionPage, 3);
  assert.ok(reversed.pages[3].changedPixels > 0);
  assert.match(run(1, a, b, '--pairing', 'number', '--tolerance', '0'), /2 changed/);
  run(2, a, b, '--tolerance', '256');
  run(2, a, b, '--pairing', 'unknown');
  run(2, a, a, '--out', out);
  assert.deepEqual(await read(), pdf);
  await writeFile(b, 'invalid');
  run(2, a, b);
});

test('a 25-page sequence shifted by one has two summary sheets and two changes', async t => {
  const dir = await temporary(t);
  const paths = [];
  for (const offset of [0, 1]) {
    const html = Array.from({ length: 25 }, (_, i) =>
      `<section style="margin-left:${(i + offset) * 6}pt"></section>`).join('');
    const css = '@page{size:180pt 90pt;margin:0}body{margin:0}section{width:4pt;height:72pt;background:#000}section+section{page-break-before:always}';
    const doc = await renderPdf({ html, css });
    assert.equal(doc.pages, 25);
    paths.push(join(dir, offset + '.pdf'));
    await writeFile(paths.at(-1), doc.pdf);
  }
  const data = await check(paths, { out: join(dir, 'review') });
  assert.deepEqual(data.pages.map(p => p.status), ['Removed', ...Array(24).fill('Same'), 'Added']);
});

test('the runner rejects paths outside the workspace and non-PDF input names', async t => {
  const dir = await temporary(t);
  const env = {
    ...process.env, GITHUB_WORKSPACE: dir, GITHUB_STEP_SUMMARY: join(dir, 'summary'),
    GITHUB_OUTPUT: join(dir, 'outputs'), ORIGINAL_PDF: 'original.pdf', REVISION_PDF: 'insert.pdf',
    PDF_PAIRING: 'content', PDF_TOLERANCE: '16', PDF_FAIL_ON_CHANGE: 'true',
  };
  for (const name of ['../original.pdf', '/original.pdf', 'file.txt', 'a\\b.pdf', 'C:/original.pdf']) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'action.mjs')], {
      cwd: dir, env: { ...env, ORIGINAL_PDF: name }, encoding: 'utf8',
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /workspace-relative/);
  }
});

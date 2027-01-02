// SPDX-License-Identifier: MIT
import { appendFileSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

function input(name, workspace) {
  const parts = name.split('/');
  if (!/\.pdf$/i.test(name) || /[\\:\x00-\x1f]/.test(name) || parts.some(p => !p || p === '..' || p === '.')) {
    throw Error('Use workspace-relative PDF paths with forward slashes.');
  }
  let path = workspace;
  for (const part of parts) {
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw Error('Symlinks are not supported.');
  }
  if (!lstatSync(path).isFile()) throw Error('Expected a PDF file.');
  return path;
}

function run(env) {
  const workspace = realpathSync(env.GITHUB_WORKSPACE);
  const original = input(env.ORIGINAL_PDF, workspace);
  const revision = input(env.REVISION_PDF, workspace);
  if (!['true', 'false'].includes(env.PDF_FAIL_ON_CHANGE)) throw Error('Set fail-on-change to true or false.');
  const directory = resolve('reports');
  const result = spawnSync(process.execPath, [
    'check.mjs', original, revision, '--out', directory,
    '--tolerance', env.PDF_TOLERANCE, '--pairing', env.PDF_PAIRING,
  ], { timeout: 120000, encoding: 'utf8' });
  // Keep parser messages and file names out of runner workflow commands.
  if (result.error || ![0, 1].includes(result.status)) {
    throw Error('Could not compare the PDFs. Check file limits, permissions, pairing and tolerance.');
  }
  const { pages, pairing, tolerance } = JSON.parse(readFileSync(join(directory, 'comparison.json')));
  const different = pages.some(p => p.status !== 'Same');
  if (different !== Boolean(result.status)) throw Error('Incomplete comparison.');
  const outputs = { directory, different, reject: different && env.PDF_FAIL_ON_CHANGE === 'true' };
  for (const status of ['Added', 'Removed', 'Changed']) {
    outputs[status.toLowerCase()] = pages.filter(p => p.status === status).length;
  }
  const rows = pages.map(p =>
    `| ${p.originalPage ?? '—'} | ${p.revisionPage ?? '—'} | ${p.status} | ${p.changedPixels} | ${p.sizeChanged ? 'Yes' : '–'} |`);
  appendFileSync(env.GITHUB_STEP_SUMMARY, [
    '### Fullbleed PDF comparison', '',
    `**${outputs.added} added · ${outputs.removed} removed · ${outputs.changed} changed**`, '',
    `Matched by ${pairing} at 108 dpi, RGB tolerance ${tolerance}.`, '',
    '| Original | Revision | Result | Changed pixels | Resized |',
    '| ---: | ---: | --- | ---: | --- |', ...rows, '',
  ].join('\n'));
  for (const [key, value] of Object.entries(outputs)) appendFileSync(env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

try {
  run(process.env);
} catch (error) {
  console.error('PDF check failed.', error.code || error.message);
  process.exitCode = 2;
}

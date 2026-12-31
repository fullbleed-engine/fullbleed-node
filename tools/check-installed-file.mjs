// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { renderPdf, renderFile } from 'fullbleed';

const file = 'trip pass/reservation.html';
const { prepareFile } = createRequire(import.meta.url)('fullbleed');
const job = await prepareFile(file);
assert.deepEqual(Object.keys(job.assets), ['local-1.svg']);
assert.match(job.css, /DM Serif Display/);
assert.match(job.css, /size: 148mm 210mm/);
const result = await renderFile(file, { maxPages: 1, previewDpi: 144 });
assert.equal(result.pages, 1);
assert.equal(result.previews.length, 1);
assert.equal(result.missingGlyphs, 0);
assert.deepEqual((await renderPdf(job)).pdf, result.pdf);

const cli = join('node_modules', 'fullbleed', 'src', 'cli.cjs');
const run = spawnSync(process.execPath, [cli, 'render', file, '--asset-root', 'trip pass'], { timeout: 45000 });
assert.ifError(run.error);
assert.equal(run.status, 0, run.stderr.toString());
assert.deepEqual(await readFile('trip pass/reservation.pdf'), result.pdf);
await writeFile('trip pass/reservation.png', result.previews[0]);

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
console.log(JSON.stringify({ pdf: hash(result.pdf), preview: hash(result.previews[0]) }));

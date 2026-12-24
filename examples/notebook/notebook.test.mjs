// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import { githubFile, githubNotebook, loadNotebook } from '../markdown/github.mjs';
import { share, sharedFile } from './links.mjs';
import { compose, limit, readNotebook, selection } from './notebook.mjs';

const sample = readNotebook(readFileSync(new URL('./harbor.ipynb', import.meta.url)));
const markdown = (source, metadata = {}) => ({ cell_type: 'markdown', source, metadata });
const data = bundle => ({ output_type: 'display_data', data: bundle });
const code = (outputs, metadata = {}) => ({ cell_type: 'code', source: ['private', 'Code()'], metadata, outputs });
const print = (cells, opts) => compose(MarkdownIt, { cells }, opts);
const png = sample.cells[3].outputs[0].data['image/png'];
const publicFile = githubNotebook('team/test/blob/v1/demos/A%20%26%20B.ipynb');
const path = 'https://fullbleed-engine.github.io/fullbleed-node/notebook/';

test('notebook v4, list-valued strings, bytes and cell limits', () => {
  for (const raw of ['{', 'null', '{}', '{"nbformat":3,"cells":[{}]}', '{"nbformat":4,"cells":[]}']) {
    assert.throws(() => readNotebook(Buffer.from(raw)));
  }
  assert.throws(() => readNotebook(Uint8Array.of(0xc3)), /UTF-8/);
  assert.throws(() => readNotebook(new Uint8Array(limit + 1)), /8 MiB/);
  assert.throws(() => readNotebook(Buffer.from(JSON.stringify({ nbformat: 4, cells: Array(2001).fill({}) }))), /2,000/);
  assert.match(print([markdown(['Some', 'thing'])]).job.html, /Something/);
  assert.throws(() => print([markdown(['a', 5])]), /Cell 1/);
  assert.throws(() => print([null]), /Cell 1/);
  assert.throws(() => print([code(null)]), /Cell 1/);
  assert.throws(() => print([markdown('x')], { mode: 'unknown' }));
  assert.throws(() => print([markdown('x')], { paper: 'A3' }));
});

test('report keeps saved chart and rectangular pandas cells without code or fallback text', () => {
  const { job, summary, notices } = print(sample.cells);
  assert.deepEqual(summary, { count: 7, selected: 7, inputs: 0, pictures: 1, results: 2 });
  assert.deepEqual(notices, []);
  assert.match(job.html, /<td>4,960<\/td>/);
  assert.match(job.html, /<img src="assets\/figure-1.png"/);
  assert.doesNotMatch(job.html, /import pandas|class="dataframe"|plt\.show/);
  assert.deepEqual(Buffer.from(job.assets['figure-1.png']), Buffer.from(png, 'base64'));
});

test('review, code only, cell ranges and no printable content', () => {
  assert.deepEqual(selection('4, 1-2, 2', 5), [1, 2, 4]);
  for (const invalid of ['-1', '3-2', '1-', '1,', '1e1', '0', '8', '2'.repeat(121)]) {
    assert.throws(() => selection(invalid, 7));
  }
  const review = print(sample.cells, { mode: 'review', range: '4,1' });
  assert.match(review.job.html, /water[\s\S]*plt\.show\(\)[\s\S]*<img/);
  assert.doesNotMatch(review.job.html, /import pandas|4,960/);
  const source = print(sample.cells, { mode: 'source' });
  assert.equal(source.summary.inputs, 3);
  assert.equal(source.summary.results, 0);
  assert.deepEqual(source.job.assets, {});
  assert.match(source.job.html, /import pandas/);
  assert.throws(() => print([code([])]), /Nothing to print/);
});

test('cell flags remove content before processing in review mode', () => {
  const hidden = [{ output_type: 'stream', text: 'do-not-print' }];
  const cells = [markdown('Safe'), markdown('secret', { tags: ['remove-cell'] }),
    code(hidden, { tags: ['remove-cell'] }),
    code(hidden, { tags: ['remove-output', 'remove-input'] }),
    code(hidden, { tags: ['remove-outputs'], transient: { remove_source: true } }),
    code(hidden, { jupyter: { source_hidden: true, outputs_hidden: true } })];
  const { job } = print(cells, { mode: 'review' });
  assert.match(job.html, /Safe/);
  assert.doesNotMatch(job.html, /privateCode|do-not-print|secret/);
  assert.throws(() => print([markdown('secret', { tags: 'remove-cell' })]));
});

test('Markdown, raw HTML, table cells, text and terminal escape codes stay inert', () => {
  const html = '<div>\n<style scoped>td{ color:red }</style><table onclick="bad()">'
    + '<tr><td>&lt;script&gt;&amp; hello</td></tr></table>\n</div>';
  const { job, notices } = print([
    markdown('<script>bad()</script> ![icon](https://example.org/icon.png) [Read](https://example.org)'),
    { cell_type: 'raw', source: '<img src="secret">' },
    code([data({ 'text/html': html }), { output_type: 'stream', text: ['\x1b[32mline\x1b[0m', '1'] },
      { output_type: 'error', traceback: ['\x1b[31mError', '<iframe>'] },
      data({ 'text/markdown': '**test**' })]),
  ]);
  assert.doesNotMatch(job.html, /<script|<iframe|<img|<style|onclick|example.org|\x1b/);
  assert.match(job.html, /<td>&lt;script&gt;&amp; hello<\/td>/);
  assert.match(job.html, /line1/);
  assert.match(job.html, /<strong>test<\/strong>/);
  assert.equal(notices.length, 1);
});

test('unsupported outputs and nested tables fall back explicitly', () => {
  const { job, notices } = print([code([
    data({ 'text/html': '<table><tr><td><img src="x"></td></tr></table>', 'text/plain': 'alternative' }),
    data({ 'application/javascript': 'bad()' }),
    data({ 'text/html': '<table><tr><td colspan="2">hidden</td></tr></table>', 'text/plain': 'plain' }),
  ])]);
  assert.doesNotMatch(job.html, /img|bad\(\)|hidden|table/);
  assert.match(job.html, /alternative[\s\S]*Output unavailable[\s\S]*plain/);
  assert.equal(notices.length, 2);
});

test('bounded PNG and JPEG assets with generated names and no network fallback', () => {
  const attachment = { 'image/png': [png.slice(0, 40), png.slice(40)] };
  const cell = { ...markdown('![plot](attachment:a%20b.png)'), attachments: { 'a b.png': attachment } };
  assert.deepEqual(Object.keys(print([cell]).job.assets), ['figure-1.png']);
  const jpeg = Buffer.from([255, 216, 255, 224, 0, 3, 0, 255, 194, 0, 8, 8, 0, 200, 0, 100, 1]);
  const picture = print([code([data({ 'image/jpeg': jpeg.toString('base64') })])]);
  assert.match(picture.job.html, /width:75.00pt;height:150.00pt/);
  const giant = Buffer.from(png, 'base64');
  giant.writeUInt32BE(10000, 16);
  for (const payload of ['not-valid', 'aGk=', giant.toString('base64')]) {
    assert.throws(() => print([code([data({ 'image/png': payload })])]), /Cell 1/);
  }
  assert.throws(() => print(Array(51).fill(cell)), /fewer cells/);
  assert.throws(() => print([markdown('x'.repeat(400001))]), /fewer cells/);
});

test('print links keep a public file and selected view, not a local URL', () => {
  const options = { mode: 'review', paper: 'Letter', range: '1,3-6' };
  const { link, badge } = share(path + '?other#ignored', publicFile, options);
  assert.ok(link.startsWith(path + '#github=team/test/blob/v1/demos/A%20%26%20B.ipynb&'));
  assert.deepEqual(sharedFile(new URL(link).hash, githubNotebook), { file: publicFile, ...options });
  assert.ok(badge.endsWith('](' + link + ')'));
  assert.equal(sharedFile('', githubNotebook), null);
  assert.deepEqual(githubNotebook(publicFile.raw), publicFile);
  for (const value of ['a/b', 'a/b/blob/HEAD/README.md', 'a/b/blob/main/%2e%2e/a.ipynb',
    'a/b/blob/main/%2fattack.ipynb', 'a/b/blob/main/a.ipynb?key=x', 'https://example.com/a/b/blob/main/a.ipynb']) {
    assert.throws(() => githubNotebook(value));
  }
  assert.throws(() => githubFile(publicFile.url));
  assert.throws(() => sharedFile('#github=' + publicFile.handle + '&range=oops', githubNotebook));
});

test('public reads omit credentials, reject redirects and enforce the streaming size cap', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('12345'));
  assert.deepEqual(await loadNotebook(publicFile, undefined, 5), new TextEncoder().encode('12345'));
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://raw.githubusercontent.com/team/test/v1/demos/A%20%26%20B.ipynb');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer');
  await assert.rejects(loadNotebook(publicFile, undefined, 4), /8 MiB/);
});

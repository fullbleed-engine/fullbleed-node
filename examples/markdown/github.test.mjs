// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import { outline } from './outline.mjs';
import assert from 'node:assert/strict';
import { example, fromHash, githubFile, loadMarkdown, printLinks } from './github.mjs';

const base = 'https://fullbleed-engine.github.io/fullbleed-node/';
const README = githubFile('sample/demo');

test('read a public README, a GitHub file or a pinned raw path', () => {
  assert.equal(README.raw, 'https://raw.githubusercontent.com/sample/demo/HEAD/README.md');
  assert.deepEqual(githubFile(' https://github.com/sample/demo/#readme '), README);
  const doc = githubFile('https://github.com/owner/a.b/blob/8ef21d0/docs/A%20B.markdown#notes');
  assert.equal(doc.raw, 'https://raw.githubusercontent.com/owner/a.b/8ef21d0/docs/A%20B.markdown');
  assert.equal(doc.name, 'A B.markdown');
  assert.deepEqual(githubFile(doc.raw), doc);
  assert.equal(githubFile(example).name, 'notes.md');
});

test('drop private editor state and round-trip URL punctuation through the Markdown badge', () => {
  const file = githubFile('o/r/blob/feature/notes/Été (A+B)&D.md');
  const { link, badge } = printLinks(base + '?ignore=local#text', file, 'studio', 'Letter');
  assert.equal(link, base + '#github=o/r/blob/feature/notes/%C3%89t%C3%A9%20%28A%2BB%29%26D.md&theme=studio&paper=Letter');
  assert.equal(badge, '[![Print PDF with Fullbleed](' + base + 'print-pdf.svg)](' + link + ')');
  assert.deepEqual(fromHash(new URL(link).hash), { file, theme: 'studio', paper: 'Letter' });
  assert.deepEqual(fromHash('#github=sample/demo&theme=invalid&paper=A2'), { file: README, theme: 'field', paper: 'A4' });
  assert.equal(fromHash('#guide'), null);
});

test('retain the optional diagram setting in a section link and badge', () => {
  const { link, badge } = printLinks(base, README, 'field', 'A4', 'dispatch', true);
  assert.ok(badge.endsWith('](' + link + ')'));
  assert.deepEqual(fromHash(new URL(link).hash),
    { file: README, theme: 'field', paper: 'A4', diagrams: true, section: 'dispatch' });
  assert.equal(fromHash('#github=sample/demo&diagrams=unknown').diagrams, undefined);
});

test('share a nested section by its heading and preserve duplicate headings', () => {
  const heading = (line, level, title) => [
    { type: 'heading_open', level: 0, tag: 'h' + level, map: [line, line + 1] },
    { type: 'inline', children: [{ type: 'text', content: title }] },
    { type: 'heading_close' },
  ];
  const sections = outline([
    ...heading(0, 1, 'Guide'), ...heading(5, 2, 'Café'), ...heading(9, 3, 'Café'),
    ...heading(11, 2, 'Café-1'), ...heading(14, 1, 'More'),
  ]);
  assert.deepEqual(sections.map(s => [s.id, s.start, s.end]), [
    ['guide', 0, 14], ['café', 5, 11], ['café-1', 9, 11], ['café-1-1', 11, 14], ['more', 14, undefined],
  ]);
  const { link } = printLinks(base, README, 'ink', 'Letter', sections[2].id);
  assert.deepEqual(fromHash(new URL(link).hash), { file: README, theme: 'ink', paper: 'Letter', section: 'café-1' });
  assert.throws(() => fromHash('#github=example/demo&section=not%20valid'));
});

test('reject unsupported origin, credential, ambiguous path and non-Markdown input', () => {
  for (const input of [
    '', 'owner', 'https://github.com/', 'http://github.com/o/r', 'https://example.com/o/r',
    'https://github.com.example.com/o/r', 'https://user@github.com/o/r', 'https://github.com/o/r?key=x',
    'https://raw.githubusercontent.com/o/r/main/a.md?token=x', 'o/r/tree/main/a.md',
    'o/r/blob/main/image.svg', 'o/r/blob/README.md', 'o/r/blob/main/../README.md', 'a/b//c',
    'o/r/blob/main/%2E%2e/a.md', 'o/r/blob/main/a%2Fb.md', 'o/r/blob/main/a%5cb.md',
    'o/r/blob/main/a%00.md', 'o/r/blob/main/a%3fx.md', 'o/r/blob/main/a%GG.md',
    'o/r/blob/main/a%E2%80%AE.md', 'o/r/blob/main/%0a.md', 'o/r/blob/main/' + 'x'.repeat(2048) + '.md',
  ]) assert.throws(() => githubFile(input), undefined, input);
});

test('request only the chosen public file, without cookies, redirects or a referrer', async t => {
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('# Héro\n'));
  assert.equal(await loadMarkdown(README, controller.signal), '# Héro\n');
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(fetch.mock.calls[0].arguments, [README.raw, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal,
  }]);
});

test('enforce the byte limit across chunks and stop reading as soon as it is exceeded', async t => {
  const bytes = new TextEncoder().encode('ƒ'.repeat(100 * 1024));
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  assert.equal((await loadMarkdown(README)).length, 100 * 1024);
  let cancelled = false;
  fetch.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(c) { c.enqueue(bytes); c.enqueue(new Uint8Array([32])); },
    cancel() { cancelled = true; },
  })));
  await assert.rejects(loadMarkdown(README), /200 KiB/);
  assert.ok(cancelled);
});

test('reject missing files, empty text, partial UTF-8 and binary content', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  await assert.rejects(loadMarkdown(README), /No public file/);
  for (const bytes of ['  \n ', 'a\0b', new Uint8Array([0xc3])]) {
    fetch.mock.mockImplementation(async () => new Response(bytes));
    await assert.rejects(loadMarkdown(README), /UTF-8/);
  }
});

test('preserve math across a shared section, independently of Mermaid', () => {
  const { link, badge } = printLinks(base, README, 'field', 'A4', 'lab', true, true);
  assert.match(badge, /&diagrams=mermaid&math=tex&section=lab/);
  assert.deepEqual(fromHash(new URL(link).hash),
    { file: README, theme: 'field', paper: 'A4', diagrams: true, math: true, section: 'lab' });
  assert.equal(fromHash('#github=sample/demo&math=other').math, undefined);
});

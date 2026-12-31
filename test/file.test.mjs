// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, readFile, writeFile, mkdir, link, rm, symlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { prepareFile, renderFile, renderPdf, createRenderQueue, FullbleedError } from 'fullbleed';

const require = createRequire(import.meta.url);
const font = await readFile(new URL('../assets/fonts/DMSerifDisplay-Regular.ttf', import.meta.url));
const badge = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="15"><rect width="30" height="15" fill="#da531c"/></svg>');
const cli = fileURLToPath(new URL('../src/cli.cjs', import.meta.url));
async function project(t) {
  const dir = await mkdtemp(join(tmpdir(), 'local template '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = name => join(dir, 'book', name);
  const save = async (name, bytes) => {
    await mkdir(dirname(path(name)), { recursive: true });
    await writeFile(path(name), bytes);
    return path(name);
  };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [cli, 'render', ...args], { cwd: dir, timeout: 45000 });
    assert.ifError(r.error);
    assert.equal(r.signal, null);
    return r;
  };
  return { dir, save, run, path };
}

test('linked styles and fonts render like an explicit in-memory document in both Node module formats', async t => {
  const { save, path, run } = await project(t);
  const title = '<h1>Field guide</h1>';
  const doc = await save('guide.htm', '<link rel="stylesheet" href="styles/print.css">' +
    '<img src="./art/caf%C3%A9%20bay.svg?v=3">' + title);
  const layout = '@page{size:120mm 92mm;margin:10mm} h1{font-family:Bay;color:#132b55}';
  await save('styles/print.css', '@import "type.css" print;\n' + layout);
  await save('styles/type.css', "@font-face{font-family:Bay;src:url('../type/book.ttf')}");
  await save('type/book.ttf', font);
  await save('art/café bay.svg', badge);
  const manual = await renderPdf({ html: '<img src="assets/example.svg">' + title,
    css: '@font-face{font-family:Bay;src:url("assets/title.ttf")}\n\n' + layout,
    assets: { 'example.svg': badge }, fonts: [{ name: 'title.ttf', data: font }], previewDpi: 96 });
  const api = await renderFile(doc, { previewDpi: 96 });
  assert.equal(api.pages, 1);
  assert.equal(api.missingGlyphs, 0);
  assert.deepEqual(api.previews, manual.previews);
  assert.deepEqual(api.pdf, manual.pdf);
  const input = await require('fullbleed').prepareFile(doc);
  const queue = createRenderQueue({ concurrency: 1 });
  try {
    assert.deepEqual((await queue.renderPdf(input)).pdf, api.pdf);
  } finally { await queue.close(); }
  const result = run('book/guide.htm', '--asset-root', 'book', '-o', '-');
  assert.equal(result.status, 0, result.stderr.toString());
  assert.deepEqual(result.stdout, api.pdf);
  await link(path('art/café bay.svg'), path('keep.pdf'));
  const overwrite = run('book/guide.htm', '--asset-root', 'book', '--force', '-o', 'book/keep.pdf');
  assert.equal(overwrite.status, 2);
  assert.match(overwrite.stderr.toString(), /Refusing to replace/);
  assert.deepEqual(await readFile(path('keep.pdf')), badge);
});

test('resolve each URL at its source, preserving styles, strings, data and ordinary navigation', async t => {
  const { save, path } = await project(t);
  const doc = await save('pages/main.html', `<!doctype html>
<!-- <img src="missing.png"> --><link rel="stylesheet" media="screen" href="screen.css">
<link rel="alternate stylesheet" href="missing.css"><style>.a { color: blue }</style>
<link REL='stylesheet' href="../css/base.css#version"><style>.a { color: green }</style>
<a href="https://example.org/">Go</a>
<p style='background: url(../img/a.svg); font-family: "Fall &amp; Bay"'>Bay</p>
<img src='../img/a.svg'><img src="../img/a.svg?again"><img src="data:image/png;base64,bm8=">`);
  await save('css/base.css', String.raw`@import url(sub/size.css);
    @import "screen.css" screen;
    .a{background:url('../img/a.svg');content:"url(ignored.png)"} /* url(ignored.svg) */
    .b{background:Url(../img/b.svg);mask:url(#mask)}`);
  await save('css/sub/size.css', '.small{background:url(../../img/a.svg)}');
  await save('img/a.svg', badge);
  await save('img/b.svg', Buffer.from('other'));
  const extra = await save('app.css', '.a { color: red }');
  await assert.rejects(prepareFile(doc), /outside the asset root/);
  const job = await prepareFile(doc, { assetRoot: path('.'), cssFile: extra });
  assert.deepEqual(Object.values(job.assets), [badge, Buffer.from('other')]);
  assert.match(job.html, /src="assets\/local-1.svg"/);
  assert.match(job.html, /url\(&quot;assets\/local-1.svg&quot;\)/);
  assert.match(job.html, /&quot;Fall &amp; Bay&quot;/);
  assert.match(job.html, /https:\/\/example.org\//);
  assert.match(job.html, /src="data:image/);
  assert.match(job.css, /blue.*small.*background:.*green.*red/s);
  assert.match(job.css, /content:"url\(ignored.png\)"/);
  assert.match(job.css, /url\(#mask\)/);
  assert.doesNotMatch(job.css, /@import/);
  assert.equal(job.css.match(/assets\/local-1.svg/g).length, 2);
  assert.match(job.css, /local-2.svg/);
});

test('opt-in root rejects links, off-root paths, remote URLs, import cycles and unlisted formats', async t => {
  const { save, path, dir } = await project(t);
  await save('../private.svg', badge);
  for (const src of ['../private.svg', '%2e%2e/private.svg', String.raw`..\\private.svg`,
    'file:///private.svg', 'https://example.invalid/missing.svg', '//example.invalid/no.png',
    'C:/Users/other/photo.png', '/photo.png', '%2Fabsolute.svg', 'a%00.svg', 'bad%zz.png', 'file.txt']) {
    const file = await save('x.html', `<img src="${src}">`);
    await assert.rejects(prepareFile(file), error => error instanceof FullbleedError && error.code === 'FILE_INPUT' &&
      !/ENOENT/.test(error.message), src);
  }
  const file = await save('x.html', '<link rel="stylesheet" href="x.css">');
  await save('x.css', '@import url("./y.css");');
  await save('y.css', '@import url(x.css);');
  await assert.rejects(prepareFile(file), /Circular stylesheet/);
  await save('y.css', 'h1{background:url(https://example.invalid/img.jpg)}');
  await assert.rejects(prepareFile(file), /Remote/);
  await save('y.css', String.raw`.x{background:url(\2e \2e /private.svg)}`);
  await assert.rejects(prepareFile(file), /outside the asset root/);
  await assert.rejects(prepareFile(file, { signal: AbortSignal.abort() }), { code: 'ABORTED' });
  await assert.rejects(renderFile(file, { html: 'other' }), { code: 'INVALID_INPUT' });
  await assert.rejects(prepareFile(file, { arbitrary: true }), { code: 'INVALID_INPUT' });
  await save('x.html', '<base href="../"><img src="private.svg">');
  await assert.rejects(prepareFile(file), /base href/);
  await save('x.html', '<img src="linked/private.svg">');
  await symlink(dir, path('linked'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(prepareFile(file), /Links are not allowed/);
});

test('unrequested assets stay unread and a failed export preserves existing output', async t => {
  const { save, run, path } = await project(t);
  await save('a.html', '<img src="missing.svg"><p>Existing behavior</p>');
  const ordinary = run('book/a.html');
  assert.equal(ordinary.status, 0, ordinary.stderr.toString());
  const pdf = await readFile(path('a.pdf'));
  const missing = run('book/a.html', '--asset-root', 'book', '--force');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr.toString(), /FILE_INPUT.*missing.svg/);
  assert.deepEqual(missing.stdout, Buffer.alloc(0));
  assert.deepEqual(await readFile(path('a.pdf')), pdf);
  for (const args of [['-', '-o', '-'], ['book/a.html', '--asset', 'a.png=image.png'], ['book/a.html', '--font', 'body.ttf']]) {
    assert.equal(run(...args, '--asset-root', 'book').status, 2);
  }
  const file = await save('a.html', '<style>/* url(lost.png) */</style><p>Local only</p>');
  await save('unused.css', '@import "missing.css";');
  const empty = await prepareFile(file);
  assert.deepEqual(Object.keys(empty.assets), []);
  assert.deepEqual(empty.fonts, []);
  await save('a.html', '<link rel=stylesheet href="a.css">'.repeat(6));
  await save('a.css', '/*' + 'x'.repeat(800000) + '*/');
  await assert.rejects(prepareFile(file), /Expanded CSS/);
});

test('reports the source file and enforces expansion, reference and import limits', async t => {
  const { save, path } = await project(t);
  const file = await save('guide.html', '<link rel="stylesheet" href="styles/print.css">');
  await assert.rejects(prepareFile(file), err => err instanceof FullbleedError &&
    err.code === 'FILE_INPUT' && err.message.includes('print.css') && !err.message.includes(path('.')));
  await assert.rejects(prepareFile(file, { assetRoot: file }), /directory/);
  await save('styles/print.css', Buffer.from([0xc1, 0xff]));
  await assert.rejects(prepareFile(file), /UTF-8.*print.css/);
  await save('styles/print.css', '@import "0.css";');
  for (let i = 0; i < 15; i++) await save(`styles/${i}.css`, `@import "${i + 1}.css";`);
  await assert.rejects(prepareFile(file), /16 nested stylesheets/);
  await save('guide.html', '<img src="a.svg">'.repeat(4097));
  await assert.rejects(prepareFile(file), /Too many asset references/);
  await save('guide.html', '<style>.x{background:' + 'url("a.svg") '.repeat(4096) + '}</style>');
  await save('a.svg', badge);
  await assert.rejects(prepareFile(file), /4096 references/);
  await save('guide.html', 'x'.repeat(4000001));
  await assert.rejects(prepareFile(file), /4,000,000 bytes/);
});

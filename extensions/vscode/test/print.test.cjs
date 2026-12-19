// SPDX-License-Identifier: MIT
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { prepare, printer, selectAssets, fileName } = require('../src/print.cjs');
const sample = require('../src/sample.cjs');
const output = join(__dirname, '..', 'output');
const source = { path: '/work/report.md', scheme: 'file' };
const layout = { paper: 'A4', theme: 'field' };
const uri = path => ({ ...source, path });

test('names, settings, raw markup, absent files and boundaries', () => {
  assert.equal(fileName('/home/notes.02.MARKDOWN'), 'notes.02.pdf');
  assert.equal(fileName('Untitled-2'), 'Untitled-2.pdf');
  const { document, skippedImages } = prepare(
    '<script>alert(1)</script>\n\n![Missing](no-file.png)\n\n![Cloud](https://example.org/image.jpg)', layout);
  assert.equal(skippedImages, 2);
  assert.doesNotMatch(document.html, /<script|<img/);
  assert.match(document.html, /&lt;script&gt;/);
  assert.deepEqual(Object.keys(document.assets), []);
  for (const text of [' ', 'ñ'.repeat(102401)]) assert.throws(() => prepare(text, layout));
  for (const option of [{ theme: '__proto__' }, { paper: 'A3' }, { css: 'x'.repeat(32769) }]) {
    assert.throws(() => prepare(sample, { ...layout, ...option }));
  }
});

test('only user-picked assets are read, with atomic selection and byte limits', async () => {
  const opened = [];
  const io = {
    stat: ({ path }) => ({ size: path.includes('large') ? 21000000 : 5 }),
    readFile: ({ path }) => { opened.push(path); return Buffer.from('bytes'); },
  };
  const picked = await selectAssets(io, {}, source, [uri('/work/charts/x.png'), uri('/else/y.jpeg')], 'images');
  assert.deepEqual(Object.keys(picked.images), ['charts/x.png', 'y.jpeg']);
  const add = (paths, kind = 'images') => selectAssets(io, picked, source, paths.map(uri), kind);
  await assert.rejects(add(['/work/large.jpg']), /20 MiB/);
  await assert.rejects(add(['/work/x.svg']), /PNG/);
  await assert.rejects(add(['/work/f.zip'], 'font'), /font/);
  assert.deepEqual(opened, ['/work/charts/x.png', '/else/y.jpeg']);
  await assert.rejects(add(['/a/f.png', '/b/f.png']), /same name/);
  await assert.rejects(add(Array.from({ length: 11 }, (_, i) => '/work/' + i + '.jpg')), /12 images/);
  assert.deepEqual(Object.keys(picked.images), ['charts/x.png', 'y.jpeg']);
  const untitled = await selectAssets(io, {}, { scheme: 'untitled' }, [uri('/x/one.png')], 'images');
  assert.deepEqual(Object.keys(untitled.images), ['one.png']);
});

test('real print output, page previews, cancellation and worker recovery', async t => {
  fs.mkdirSync(output, { recursive: true });
  const engine = printer();
  t.after(() => engine.dispose());
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(engine.render(sample, layout, aborted.signal, true), { code: 'ABORTED' });
  await assert.rejects(engine.render('# Test\n\n\u{10ffed}', layout), { code: 'MISSING_GLYPHS' });
  for (const theme of ['field', 'studio', 'ink']) {
    const options = { theme, paper: theme === 'field' ? 'A4' : 'Letter' };
    const result = await engine.render(sample, options, undefined, true);
    assert.equal(result.skippedImages, 0);
    assert.equal(result.pages, 1);
    assert.equal(result.previews.length, result.pages);
    assert.equal(result.previews[0].toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(result.pdf.toString('ascii', 0, 5), '%PDF-');
    const direct = await engine.render(sample, options, undefined, false);
    assert.equal(direct.previews.length, 0);
    assert.deepEqual(direct.pdf, result.pdf);
    fs.writeFileSync(join(output, theme + '.pdf'), result.pdf);
    fs.writeFileSync(join(output, theme + '.png'), result.previews[0]);
  }
  const icon = fs.readFileSync(join(__dirname, '../media/icon.png'));
  const data = fs.readFileSync(join(__dirname, '../node_modules/fullbleed/assets/fonts/DMSerifDisplay-Regular.ttf'));
  const io = {
    stat: () => ({ size: data.length }),
    readFile: file => file.path.endsWith('.png') ? icon : data,
  };
  const font = await selectAssets(io, {}, source, [uri('/test/DMSerifDisplay-Regular.ttf')], 'font');
  const files = await selectAssets(io, font, source, [uri('/work/charts/icon.png')], 'images');
  const withImage = await engine.render('# Mark\n\n![Test](./charts/icon.png)\n\n## Second page\n\nDetails', {
    ...layout, ...files, css: 'h2 { break-before: page } img { width: 80px }',
  }, undefined, true);
  assert.equal(withImage.skippedImages, 0);
  assert.equal(withImage.pages, 2);
  assert.equal(withImage.previews.length, 2);
  fs.writeFileSync(join(output, 'image.pdf'), withImage.pdf);
});

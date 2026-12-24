// SPDX-License-Identifier: MIT
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const fs = require('node:fs');
const { deflateSync, inflateSync } = require('node:zlib');
const { randomBytes } = require('node:crypto');
const { prepare, printer, fileName } = require('../src/print.cjs');
const { playgroundLink, readPlaygroundLink } = require('../src/html.cjs');
const ticket = require('../src/ticket.cjs');
const options = { language: 'html', css: ticket.css };
const out = join(__dirname, '..', 'output');

test('HTML uses authored print CSS and explicit assets without a Markdown theme', () => {
  assert.equal(fileName('/work/news.HTML'), 'news.pdf');
  assert.equal(fileName('/work/index.htm'), 'index.pdf');
  const markup = '<style>@page { size: Letter }</style><h1>Field notes</h1>';
  assert.deepEqual(prepare(markup, { language: 'html' }).document, { html: markup, css: '', assets: {} });
  assert.throws(() => prepare(' ', options), /HTML/);
  assert.throws(() => prepare('ñ'.repeat(102401), options), /200 KiB/);
  assert.throws(() => prepare(markup, { ...options, css: 'ñ'.repeat(16385) }), /32 KiB/);
  const images = { 'assets/a.png': Buffer.from('1'), 'a.png': Buffer.from('2') };
  assert.throws(() => prepare(markup, { ...options, images }), /same asset path/);
});

test('the playground snapshot contains only editor text, and refuses files and large payloads', () => {
  const html = '<p>Étoile 大</p><!-- #/? -->';
  const prefix = 'https://docs.fullbleed.dev/playground/#code-v1-';
  const link = playgroundLink(html, { ...options, path: 'private' });
  assert.ok(link.startsWith(prefix));
  assert.deepEqual(readPlaygroundLink(link), { html, css: ticket.css });
  const data = Buffer.from(link.slice(prefix.length), 'base64url');
  assert.deepEqual(JSON.parse(inflateSync(data)), [html, ticket.css]);
  for (const privateFile of [{ font: {} }, { images: { cover: 'x' } }]) {
    assert.throws(() => playgroundLink(html, privateFile), /local files/);
  }
  assert.throws(() => playgroundLink('x'.repeat(49152), {}), /Too much/);
  assert.throws(() => playgroundLink(randomBytes(12000).toString('hex'), {}), /Too much/);
});

test('pasted links require a complete bounded UTF-8 HTML and CSS pair', () => {
  const prefix = 'https://docs.fullbleed.dev/playground/#code-v1-';
  const pack = value => deflateSync(JSON.stringify(value));
  const encode = bytes => prefix + bytes.toString('base64url');
  const example = pack(['<p>A</p>', '']);
  const valid = encode(example);
  assert.deepEqual(readPlaygroundLink(valid), { html: '<p>A</p>', css: '' });
  for (const invalid of [
    '', prefix, '#invoice', valid.replace('.dev/', '.dev.example/'), valid + '=',
    prefix + 'a'.repeat(8000), prefix + 'bad', encode(example.subarray(0, -1)),
    encode(Buffer.concat([example, Buffer.of(0)])), encode(pack(['a', 2])),
    encode(pack(['a', '', 'b'])), encode(pack(['a'.repeat(50000), ''])),
    encode(pack(['a', 'x'.repeat(32769)])), encode(pack(['  ', ''])),
    encode(deflateSync(Buffer.from('["\xff",""]', 'binary'))),
    encode(deflateSync('private text')),
  ]) {
    assert.throws(() => readPlaygroundLink(invalid), error =>
      /Paste a complete/.test(error.message) && !error.message.includes('private'));
  }
});

test('original ticket, CSS revisions, a custom font and a picked image render in the worker', async t => {
  fs.mkdirSync(out, { recursive: true });
  const engine = printer();
  t.after(() => engine.dispose());
  const write = (name, data) => fs.writeFileSync(join(out, name), data);
  const edited = { html: ticket.html.replace('After Hours', 'Moonlight'), css: ticket.css.replace('#ffb38d', '#ffdb75') };
  for (const [name, source] of [['ticket', ticket], ['moonlight', edited]]) {
    const result = await engine.render(source.html, { ...options, css: source.css }, undefined, true);
    const direct = await engine.render('<style>' + source.css + '</style>' + source.html, { language: 'html' });
    assert.equal(result.pages, 1);
    assert.deepEqual(result.pdf, direct.pdf);
    assert.equal(result.previews.length, 1);
    write(name + '.pdf', result.pdf);
    write(name + '.png', result.previews[0]);
    write(name + '.html', source.html);
    write(name + '.css', source.css);
    write(name + '.url.txt', playgroundLink(source.html, source));
  }
  const logo = fs.readFileSync(join(__dirname, '../media/icon.png'));
  const data = fs.readFileSync(join(__dirname, '../node_modules/fullbleed/assets/fonts/DMSerifDisplay-Regular.ttf'));
  const result = await engine.render('<p>Local image</p><img src="assets/logo.png">', {
    language: 'html', images: { 'assets/logo.png': logo }, font: { name: 'body.ttf', data },
  });
  write('html-image.pdf', result.pdf);
});

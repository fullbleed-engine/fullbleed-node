// SPDX-License-Identifier: MIT
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
const { prepareMarkdownWithMath } = require('fullbleed/markdown');
const { prepare, printer } = require('../src/print.cjs');

const root = join(__dirname, '..');
const output = join(root, 'output');
const path = join(root, 'src/physics.md');
const source = readFileSync(path, 'utf8');
const page = { paper: 'A4', theme: 'field' };
const math = { ...page, math: true };

test('print the six equations in the browser worksheet and match the CLI', async t => {
  assert.equal(source, readFileSync(join(root, '../../examples/markdown/math/sample.md'), 'utf8'));
  const plain = prepare(source, page);
  assert.match(plain.document.html, /\\frac/);
  assert.doesNotMatch(plain.document.html, /<svg /);
  const result = await prepare(source, math);
  assert.equal(result.document.html.match(/<svg /g).length, 6);
  assert.deepEqual(result, await prepareMarkdownWithMath(source, page));
  const engine = printer();
  t.after(() => engine.dispose());
  const preview = await engine.render(source, math, undefined, true);
  const direct = await engine.render(source, math, undefined, false);
  assert.equal(preview.pages, 1);
  assert.equal(preview.skippedImages, 0);
  assert.deepEqual(preview.pdf, direct.pdf);
  assert.equal(direct.previews.length, 0);
  const file = join(root, 'node_modules/fullbleed/src/cli.cjs');
  const cli = execFileSync(process.execPath, [file, 'markdown', '-', '--math', '-o', '-'],
    { input: source, windowsHide: true });
  assert.deepEqual(preview.pdf, cli);
  const edited = source.replace('The pendulum clock', 'A clock in the workshop')
    .replace('$L$', '$\\ell$').replace('\\frac{L}', '\\frac{\\ell}').replace('L = g', '\\ell = g');
  assert.equal(edited.match(/\\ell/g).length, 3);
  const revision = await engine.render(edited, math, undefined, true);
  assert.equal(revision.pages, 1);
  assert.notDeepEqual(revision.pdf, preview.pdf);
  mkdirSync(output, { recursive: true });
  for (const [name, content, result] of [['physics', source, preview], ['swing', edited, revision]]) {
    writeFileSync(join(output, name + '.md'), content);
    writeFileSync(join(output, name + '.pdf'), result.pdf);
    writeFileSync(join(output, name + '.png'), result.previews[0]);
  }
});

test('TeX retains selected images and settings without consuming their bytes', async () => {
  const asset = readFileSync(join(root, 'media/icon.png'));
  const bytes = Buffer.from(asset);
  const options = { paper: 'Letter', theme: 'ink', images: { 'icon.png': bytes }, css: 'p { color: navy }' };
  const text = 'Pay $5 or $10. Keep `$x$`. ![Icon](icon.png) ![Missing](other.png)\n\n~~~math\nx^2\n~~~';
  const job = await prepare(text, { ...options, math: true });
  const expected = await prepareMarkdownWithMath(text, options);
  assert.equal(job.document.html, expected.document.html);
  assert.equal(job.document.css, expected.document.css);
  assert.match(job.document.html, /Pay \$5 or \$10\. Keep <code>\$x\$<\/code>/);
  assert.equal(job.skippedImages, 1);
  assert.deepEqual(Buffer.from(Object.values(job.document.assets)[0]), asset);
  assert.deepEqual(bytes, asset);
});

test('bad equations, a cancelled edit and shutdown leave no stale preview', async () => {
  const engine = printer();
  const controller = new AbortController();
  try {
    await assert.rejects(engine.render('$x$ and $\\frac{1}$', math), /Equation 2\. Check/);
    await assert.rejects(engine.render('$x$ '.repeat(81), math), /Equation 81\./);
    const pending = engine.render(source, math, controller.signal, true);
    controller.abort();
    await assert.rejects(pending, { code: 'ABORTED' });
    await assert.rejects(engine.render(source, math, controller.signal), { code: 'ABORTED' });
    const result = await engine.render('$x$', math, undefined, true);
    assert.equal(result.pages, 1);
    const next = engine.render(source, math);
    const closed = engine.dispose();
    await assert.rejects(next, { code: 'ABORTED' });
    await closed;
  } finally { await engine.dispose(); }
});

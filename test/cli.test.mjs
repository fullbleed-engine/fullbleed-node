// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, readdir, link } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareTable } from 'fullbleed/table';
import { renderPdf, version } from '../src/index.js';

const cli = fileURLToPath(new URL('../src/cli.cjs', import.meta.url));
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'fullbleed cli '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return {
    path: name => join(dir, name),
    read: name => readFile(join(dir, name)),
    save: (name, data) => writeFile(join(dir, name), data),
    list: () => readdir(dir),
    run(args, { input, error, preload, status } = {}) {
      const flags = preload ? ['--require', preload] : [];
      const p = spawnSync(process.execPath, [...flags, cli, ...args], { cwd: dir, input, timeout: 45000 });
      assert.ifError(p.error);
      assert.equal(p.signal, null);
      if (error) {
        assert.notEqual(p.status, 0);
        if (status !== undefined) assert.equal(p.status, status, p.stderr.toString());
        assert.match(p.stderr.toString(), error);
        assert.equal(p.stdout.length, 0);
      } else {
        assert.equal(p.status, 0, p.stderr.toString());
      }
      return p.stdout;
    },
  };
}

test('help, version and unknown commands never create output', async t => {
  const { run, list } = await fixture(t);
  for (const args of [[], ['--help'], ['render', '-h'], ['markdown', '--help'], ['csv', '-h']]) assert.match(run(args).toString(), /npx fullbleed demo/);
  assert(run(['-v']).toString().includes(version));
  run(['install'], { error: /Choose demo, render, markdown or csv/ });
  run(['demo', '--force'], { error: /directory/ });
  assert.deepEqual(await list(), []);
});

test('render validates automation options before opening the input', async t => {
  const { run, list } = await fixture(t);
  for (const [option, value] of [
    ['--max-pages', '0'], ['--max-pages', '1.2'], ['--max-pages', '4294967296'],
    ['--timeout-ms', '2s'], ['--timeout-ms', '2147483648'], ['--timeout-ms', '1e2'],
    ['--isolation', 'thread'],
  ]) {
    run(['render', 'missing.html', option, value], { error: new RegExp(option), status: 2 });
  }
  run(['render', 'missing.html', '--max-pages=2', '--max-pages', '3'], { error: /Duplicate/, status: 2 });
  assert.deepEqual(await list(), []);
});

test('process rendering enforces limits and writes only after a clean exit', async t => {
  const { run, read, save, path } = await fixture(t);
  const input = '<h1>First</h1><p style="break-before:page">Second</p>';
  const pipe = ['render', '-', '-o', '-', '--isolation', 'process'];
  run([...pipe, '--max-pages', '1'], { input, error: /PAGE_LIMIT/, status: 1 });
  run([...pipe, '--timeout-ms=1'], { input, error: /TIMEOUT/, status: 1 });

  // The test child renders a real PDF and sends it before exiting with 23.
  // Check the CLI observes that exit even when it could replace a file.
  const child = fileURLToPath(new URL('fixtures/process-driver.cjs', import.meta.url));
  await save('exit.cjs', `
    const { ChildProcess } = require('node:child_process');
    const spawn = ChildProcess.prototype.spawn;
    ChildProcess.prototype.spawn = function (options) {
      const args = options.args.map(a => a.endsWith('process-worker.cjs') ? ${JSON.stringify(child)} : a);
      return spawn.call(this, { ...options, args: [...args, 'fail-after-result'] });
    };`);
  await save('order.pdf', 'Previous order');
  run(['render', '-', '--isolation=process', '-o', 'order.pdf', '--force'],
    { input, preload: path('exit.cjs'), error: /PROCESS_FAILED.*code 23/, status: 1 });
  assert.equal((await read('order.pdf')).toString(), 'Previous order');
  const pdf = run([...pipe, '--max-pages=2', '--timeout-ms', '30000'], { input });
  assert.deepEqual(pdf, run(['render', '-', '-o', '-', '--isolation', 'worker'], { input }));
});

test('demo includes editable Northstar sources and protects an existing directory', async t => {
  const { run, read, save } = await fixture(t);
  const folder = 'Invoice project';
  run(['demo', folder]);
  const html = await read(folder + '/invoice.html'), css = await read(folder + '/invoice.css');
  const expected = await renderPdf({ html: html.toString(), css: css.toString(), previewDpi: 96 });
  assert.equal(expected.pages, 1);
  assert.deepEqual(await read(folder + '/invoice.pdf'), expected.pdf);
  assert.deepEqual(await read(folder + '/page-1.png'), expected.previews[0]);
  assert.equal(JSON.parse(await read(folder + '/package.json')).dependencies.fullbleed, version);
  await save(folder + '/invoice.html', 'Local edits');
  run(['demo', folder], { error: /already exists/ });
  assert.equal((await read(folder + '/invoice.html')).toString(), 'Local edits');
});

test('file, CSS and pipe modes agree with the Node API, including UTF-8 and multiple pages', async t => {
  const { run, read, save } = await fixture(t);
  const html = '<h1>Café</h1><p>Page 2</p>', css = '@page { size: A5 } p { break-before: page }';
  await save('a b.HTM', '\ufeff' + html);
  await save('print.css', css);
  const result = await renderPdf({ html, css });
  assert.equal(result.pages, 2);
  run(['render', 'a b.HTM', '--css', 'print.css']);
  assert.deepEqual(await read('a b.pdf'), result.pdf);
  assert.deepEqual(run(['render', '-', '--css', 'print.css', '-o', '-'], { input: html }), result.pdf);
  run(['render', '-', '--output', 'from stdin.pdf'], { input: html });
  assert.deepEqual(await read('from stdin.pdf'), (await renderPdf({ html })).pdf);
});

test('aliases, local fonts and an explicit asset resolve identically to the API', async t => {
  const { run, save } = await fixture(t);
  const html = '<p>Caslon</p><img src="assets/art/logo.svg" width="90" height="30">';
  const css = '@font-face{font-family:Brand;src:url("assets/Brand.ttf")}p{font-family:Brand}';
  const logo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30"><rect width="90" height="30" fill="#a12"/></svg>');
  const data = await readFile(new URL('./fonts/family/LibreCaslonText[wght].ttf', import.meta.url));
  await save('real=logo.svg', logo);
  await save('Brand.ttf', data);
  await save('style.css', css);
  const result = await renderPdf({ html, css, assets: { 'art/logo.svg': logo }, fonts: [{ name: 'Brand.ttf', data }] });
  const args = ['render', '-', '--css', 'style.css', '--asset', 'art/logo.svg=real=logo.svg', '--font', 'Brand.ttf', '-o', '-'];
  assert.deepEqual(run(args, { input: html }), result.pdf);
  run([...args, '--asset', 'art/logo.svg=other.svg'], { input: html, error: /Duplicate asset/ });
  run([...args, '--asset', '../parent=real=logo.svg'], { input: html, error: /Invalid asset path/ });
});

test('replacement is opt-in, protects inputs and preserves the old PDF on render failure', async t => {
  const { run, save, read, path, list } = await fixture(t);
  const html = '<p>A receipt</p>';
  await save('receipt.html', html);
  await save('receipt.pdf', 'Old document');
  run(['render', 'receipt.html'], { error: /exists/ });
  run(['render', '-', '-o', 'receipt.pdf', '--force'], { input: ' ', error: /INVALID_INPUT/ });
  assert.equal((await read('receipt.pdf')).toString(), 'Old document');
  run(['render', 'receipt.html', '--force']);
  assert.deepEqual(await read('receipt.pdf'), (await renderPdf({ html })).pdf);
  await link(path('receipt.html'), path('alias.pdf'));
  run(['render', 'receipt.html', '--force', '-o', 'alias.pdf'], { error: /Refusing/ });
  assert.equal((await read('alias.pdf')).toString(), html);
  assert.equal((await list()).length, 3);
});

test('bad flags and invalid or oversized input fail without PDF output', async t => {
  const { run, list } = await fixture(t);
  for (const args of [[], ['a', 'b'], ['-', '-o', 'x.pdf', '-o', 'y.pdf'], ['-', '-o', 'x.css'],
    ['-', '--unknown'], ['-', '-o', '-', '--force'], ['-', '-o', '-', '--asset', 'logo']]) {
    run(['render', ...args], { input: 'Hi', error: /USAGE|ERR_PARSE_ARGS/ });
  }
  const args = ['render', '-', '-o', 'report.pdf'];
  run(args, { input: Buffer.from([0xc3, 0x28]), error: /ENCODING|UTF-8/i });
  run(args, { input: Buffer.alloc(4_000_001, 0x41), error: /4000000/ });
  assert.deepEqual(await list(), []);
});

test('Markdown command handles spaces, both file extensions, stdin, stdout and custom print styles', async t => {
  const { run, save, read } = await fixture(t);
  const { prepareMarkdown } = await import('fullbleed/markdown');
  const input = '# A short note\n\nTwo **details**.';
  const css = 'h1 { font-size: 25pt; }';
  const options = { theme: 'studio', paper: 'Letter', css };
  const expected = await renderPdf(prepareMarkdown(input, options).document);
  await save('print.css', css);
  const flags = ['--paper', 'Letter', '--theme', 'studio', '--css', 'print.css'];
  for (const ext of ['md', 'MARKDOWN']) {
    await save('My notes.' + ext, input);
    run(['markdown', 'My notes.' + ext, ...flags, ...(ext === 'md' ? [] : ['--force'])]);
    assert.deepEqual(await read('My notes.pdf'), expected.pdf);
  }
  const piped = run(['markdown', '-', '-o', '-', '--isolation', 'process', ...flags], { input });
  assert.deepEqual(piped, expected.pdf);
});

test('Markdown never opens image references implicitly and preserves prior outputs on errors', async t => {
  const { run, save, read } = await fixture(t);
  const input = '# Notes\n\n![Logo](logo.png)';
  await save('logo.png', 'not an image');
  await save('old.pdf', 'existing');
  const args = ['markdown', '-', '-o', 'old.pdf', '--force', '--strict-images'];
  run(args, { input, error: /Unmapped Markdown images: 1/ });
  assert.equal((await read('old.pdf')).toString(), 'existing');
  const fromPipe = run(['markdown', '-', '-o', '-'], { input });
  assert.equal(fromPipe.subarray(0, 5).toString(), '%PDF-');
  const png = (await renderPdf({ html: '<p>A</p>', css: '@page{size:1in 1in;margin:0}', previewDpi: 72 })).previews[0];
  await save('badge.png', png);
  run([...args, '--asset', 'logo.png=badge.png'], { input });
  assert.equal((await read('old.pdf')).subarray(0, 5).toString(), '%PDF-');
  run(['markdown', '-', '-o', '-', '--max-pages', '1'],
    { input: '# Start\n\nMore\n\n' + 'Next paragraph.\n\n'.repeat(90), error: /PAGE_LIMIT/ });
});

test('Markdown validates options before opening files and HTML rejects Markdown flags', async t => {
  const { run, list } = await fixture(t);
  for (const flags of [['--paper', 'B5'], ['--theme', 'classic'], ['--font', 'one.ttf', '--font', 'two.ttf'],
    ['--theme', 'field', '--theme', 'ink'], ['--font', 'font.woff']]) {
    run(['markdown', 'missing.md', ...flags], { error: new RegExp(flags[0]), status: 2 });
  }
  run(['render', 'missing.html', '--theme', 'field'], { error: /theme/, status: 2 });
  run(['markdown', '-'], { input: '# Notes', error: /supply --output/, status: 2 });
  run(['markdown', '-', '-o', '-'], { input: ' ', error: /nonempty Markdown/ });
  assert.deepEqual(await list(), []);
});

test('csv prints only requested columns even after reordering, with custom paper and CSS', async t => {
  const { run, save, read } = await fixture(t);
  const css = '.fb-title { color: #803b10; }';
  await save('print.css', css);
  const title = 'Warehouse pick list';
  const columns = ['Code', 'Item name', 'Note'];
  const flags = ['--title', title, '--paper', 'Letter', '--css', 'print.css', '--theme', 'studio',
    '--compact', '--landscape', '--columns-per-page', '2', '--repeat-columns', '1',
    ...columns.flatMap(name => ['--column', name])];
  await save('Orders.June.CSV', '\ufeffCode,Item name,Private,Note\r\n0007,"Oak, 4""\",HIDDEN,"Left\r\nSide"\r\n');
  assert.match(run(['csv', 'Orders.June.CSV', ...flags]).toString(), /Orders.June.pdf · 2 pages/);
  const result = await renderPdf(prepareTable([['0007', 'Oak, 4"', 'Left\nSide']], {
    columns, title, theme: 'studio', paper: 'Letter', orientation: 'landscape', compact: true,
    columnsPerPage: 2, repeatColumns: 1, css,
  }));
  assert.deepEqual(await read('Orders.June.pdf'), result.pdf);
  run(['csv', 'Orders.June.CSV', ...flags], { error: /exists/, status: 2 });
  const input = 'Private\tNote\tItem name\tCode\nCHANGED\t"Left\nSide"\t"Oak, 4""\"\t0007\n';
  assert.deepEqual(run(['csv', '-', '-o', '-', '--delimiter', 'tab', ...flags, '--isolation', 'process'],
    { input }), result.pdf);
  run(['csv', 'Orders.June.CSV', ...flags, '--max-pages', '1', '--force'], { error: /page/i });
  assert.deepEqual(await read('Orders.June.pdf'), result.pdf);
});

test('csv and tsv defaults, zero repeated columns and automation safeguards', async t => {
  const { run, save, read } = await fixture(t);
  await save('test.tsv', 'A\tB\tC\r1\t2\t3\r');
  run(['csv', 'test.tsv']);
  const result = await renderPdf(prepareTable([['1', '2', '3']], { columns: ['A', 'B', 'C'] }));
  assert.deepEqual(await read('test.pdf'), result.pdf);
  run(['csv', 'test.tsv', '--columns-per-page', '2', '--repeat-columns', '0', '--force']);
  assert.notDeepEqual(await read('test.pdf'), result.pdf);
  await save('input.pdf', 'A;B\n01;02');
  run(['csv', 'input.pdf', '--force', '-o', 'input.pdf'], { error: /Refusing/, status: 2 });
  assert.equal((await read('input.pdf')).toString(), 'A;B\n01;02');
});

test('csv rejects invalid flags before opening files and invalid data before writing a PDF', async t => {
  const { run, list } = await fixture(t);
  for (const [args, error] of [
    [['--delimiter', '|'], /delimiter/], [['--column', '  '], /Empty/],
    [['--title', 'A', '--title', 'B'], /Duplicate/], [['--columns-per-page', '1'], /2 to 8/],
    [['--repeat-columns', '5'], /0 to 4/], [['--repeat-columns', '-1'], /repeat-columns/],
    [['--paper', 'B5'], /paper/], [['--theme', 'blue'], /theme/],
    [['--font', 'a.ttf'], /font/], [['--asset', 'a=b'], /asset/], [['--tailwind'], /tailwind/],
  ]) run(['csv', 'absent.csv', ...args], { error, status: 2 });
  run(['csv', '-'], { input: 'ID\n01', error: /output/, status: 2 });
  for (const [input, error] of [['ID,ID\n1,2', /unique/], ['ID,Cost\n1', /Record 2/],
    ['ID\n"missing', /quoted/], ['ID\n2', /missing/]]) {
    run(['csv', '-', '-o', 'out.pdf', '--column', 'Code'], { input, error, status: 2 });
  }
  run(['csv', '-', '-o', 'out.pdf'], { input: Buffer.from([0xfe, 0xff]), error: /utf-8/i });
  assert.deepEqual(await list(), []);
});

test('Markdown math matches the API through pipes and leaves existing files intact on errors', async t => {
  const { run, read, save } = await fixture(t);
  const { prepareMarkdownWithMath } = await import('fullbleed/markdown');
  const input = '# Area\n\nRadius $r$.\n\n$$A = \\pi r^2$$';
  const options = { paper: 'Letter', theme: 'ink' };
  const expected = await renderPdf((await prepareMarkdownWithMath(input, options)).document);
  const args = ['markdown', '-', '-o', '-', '--paper', 'Letter', '--theme', 'ink'];
  const piped = run([...args, '--math', '--isolation', 'process'], { input });
  assert.deepEqual(piped, expected.pdf);
  assert.notDeepEqual(run(args, { input }), piped);
  await save('keep.pdf', piped);
  run(['markdown', '-', '--math', '-o', 'keep.pdf', '--force'],
    { input: 'First $x$. Then $\\frac{1}$.', error: /Equation 2\. Check/, status: 1 });
  assert.deepEqual(await read('keep.pdf'), piped);
  run(['markdown', '-', '--math', '--strict-images', '-o', '-'],
    { input: '$x$ ![Plot](missing.png)', error: /Unmapped Markdown images: 1/ });
  for (const mode of ['render', 'csv']) run([mode, '--math'], { error: /Unknown option/, status: 2 });
});

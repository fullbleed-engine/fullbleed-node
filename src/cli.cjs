#!/usr/bin/env node
// SPDX-License-Identifier: MIT
'use strict';
const { parseArgs } = require('node:util');
const { createReadStream } = require('node:fs');
const { lstat, mkdir, open, readFile, rename, stat, unlink, writeFile } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { basename, dirname, join, resolve } = require('node:path');
const { renderPdf, version, engineVersion } = require('./index.cjs');
const { sourceLimit, assetLimit } = require('./render-input.cjs');

const help = `Fullbleed ${version} · HTML, Markdown and CSV to PDF · Node.js 22+

  npx fullbleed demo [NEW_DIRECTORY]
  npx fullbleed render INPUT.html [--asset-root DIR] [--tailwind] [--css FILE] [-o OUTPUT.pdf]
  npx fullbleed render - -o OUTPUT.pdf
  npx fullbleed csv INPUT.csv [--column NAME] [--title TEXT] [--landscape]
  npx fullbleed markdown INPUT.md [--math] [--theme field|studio|ink] [--paper A4|Letter]

Demo creates fullbleed-demo by default, with a PDF, PNG, template and Node project.
Write beside the input by default. Use - for stdin or stdout.

  -o, --output FILE   Write a .pdf file or pipe the PDF with -o -
  --force             Replace an existing PDF file
  --css FILE          Use a separate UTF-8 stylesheet
  --tailwind          Compile Tailwind classes in the HTML before rendering
  --asset-root DIR    Load linked CSS, images and fonts inside DIR for trusted HTML files
  --font FILE         Add a TTF or OTF font (repeatable for HTML)
  --asset NAME=FILE   Map NAME in Markdown or assets/NAME in HTML (repeatable)
  --column NAME       CSV heading to print, repeat in order (default all columns)
  --delimiter MODE    CSV separator: auto, comma, semicolon or tab
  --title TEXT        CSV report title
  --landscape         Print a wide CSV table on landscape paper
  --compact           Use smaller type and padding for CSV
  --columns-per-page N  Split CSV after 2 to 8 columns (portrait 5, landscape 7)
  --repeat-columns N  Carry this many leading columns into each group (default 1)
  --theme STYLE       Markdown or CSV theme (field, studio, ink). Default field
  --paper SIZE        Markdown or CSV paper (A4, Letter). Default A4
  --math              Typeset Markdown $...$, $$...$$ and math fences as vectors
  --strict-images     Fail on unmapped Markdown images instead of printing labels
  --isolation MODE    Use a worker (default) or a separate process
  --max-pages N       Reject a PDF longer than N pages (default 1000)
  --timeout-ms N      Render deadline in milliseconds (default 30000)
  -h, --help          Show this help
  -v, --version       Print the npm package and engine versions

Examples
  npx fullbleed csv orders.csv --column Order --column Quantity -o pick-list.pdf
  npx fullbleed markdown README.md
  npx fullbleed markdown physics.md --math
  npx fullbleed markdown notes.md --paper Letter --theme studio --asset plot.png=chart.png
  npx fullbleed render invoice.html --css print.css -o order.pdf
  npx fullbleed render invoice.html --asset-root .
  npx fullbleed render ticket.html --tailwind
  npx fullbleed render letter.html --asset logo.svg=brand.svg
  npx fullbleed render order.html --isolation process --max-pages 2 --timeout-ms 15000

Markdown prints raw HTML as text and links as labels. Map local PNG or JPEG images
explicitly. Only supplied files are available unless you opt into --asset-root.
https://docs.fullbleed.dev/getting-started/node/`;

function usage(message) {
  throw Object.assign(new Error(message + ' Run fullbleed --help for examples.'), { code: 'USAGE' });
}

async function demo(directory = 'fullbleed-demo') {
  if (!directory.trim()) usage('Choose a new demo directory.');
  const template = name => readFile(join(__dirname, '..', 'examples', 'invoice.' + name), 'utf8');
  const [html, css, script] = await Promise.all(['html', 'css', 'mjs'].map(template));
  const { pdf, previews } = await renderPdf({ html, css, previewDpi: 96 });
  const manifest = { name: 'fullbleed-demo', private: true, scripts: { start: 'node invoice.mjs .' },
    dependencies: { fullbleed: version } };
  // A demo must never replace edits, even if a previous demo used the same name.
  try {
    await mkdir(directory);
  } catch (error) {
    if (error.code === 'EEXIST') usage(directory + ' already exists. Choose a new directory.');
    throw error;
  }
  const files = { 'invoice.html': html, 'invoice.css': css, 'invoice.mjs': script,
    'package.json': JSON.stringify(manifest, null, 2) + '\n', 'invoice.pdf': pdf };
  previews.forEach((png, index) => { files[`page-${index + 1}.png`] = png; });
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(directory, name), bytes, { flag: 'wx' });
  console.log(`Open ${join(directory, 'invoice.pdf')} or page-1.png.
Edit invoice.html and invoice.css in the new directory.
From there, run npm install and then npm start to render again.`);
}

const options = {
  output: { type: 'string', short: 'o' }, force: { type: 'boolean' }, css: { type: 'string' },
  isolation: { type: 'string' }, 'max-pages': { type: 'string' }, 'timeout-ms': { type: 'string' },
};

const assets = { asset: { type: 'string', multiple: true }, font: { type: 'string', multiple: true } };
const paper = { theme: { type: 'string' }, paper: { type: 'string' } };
const commands = {
  render: { kind: 'HTML', ext: /\.html?$/i, flags: { ...options, ...assets, 'asset-root': { type: 'string' }, tailwind: { type: 'boolean' } } },
  markdown: { kind: 'Markdown', ext: /\.(?:md|markdown)$/i,
    flags: { ...options, ...assets, ...paper, math: { type: 'boolean' }, 'strict-images': { type: 'boolean' } } },
  csv: { kind: 'CSV', ext: /\.(?:csv|tsv)$/i, flags: {
    ...options, ...paper, column: { type: 'string', multiple: true }, delimiter: { type: 'string' },
    title: { type: 'string' }, landscape: { type: 'boolean' }, compact: { type: 'boolean' },
    'columns-per-page': { type: 'string' }, 'repeat-columns': { type: 'string' },
  } },
};

function limit(values, name, max, min = 1) {
  const raw = values[name];
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!/^[0-9]+$/.test(raw) || n < min || n > max) usage(`--${name} expects an integer from ${min} to ${max}.`);
  return n;
}

function parseRender(args, command) {
  const { kind, ext, flags } = commands[command];
  const { values, positionals, tokens } = parseArgs({ args, options: flags, tokens: true, allowPositionals: true });
  const seen = new Set();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (!flags[token.name].multiple && seen.has(token.name)) usage(`Duplicate --${token.name}.`);
    if (token.value !== undefined && !token.value.trim()) usage(`Empty value for --${token.name}.`);
    seen.add(token.name);
  }
  if (positionals.length !== 1 || !positionals[0].trim()) usage(`Supply one ${kind} file or - for stdin.`);
  if (command !== 'render') {
    if (values.theme && !['field', 'studio', 'ink'].includes(values.theme)) usage('Choose --theme field, studio or ink.');
    if (values.paper && !['A4', 'Letter'].includes(values.paper)) usage('Choose --paper A4 or Letter.');
  }
  if (command === 'markdown') {
    if (values.font?.length > 1) usage('Use one Markdown body font with --font.');
    if (values.font && !/\.(ttf|otf)$/i.test(values.font[0])) usage('Choose a TTF or OTF file with --font.');
  }
  let table;
  if (command === 'csv') {
    const { delimiter, column, landscape, title, compact, theme, paper } = values;
    if (delimiter && !['auto', 'comma', 'semicolon', 'tab'].includes(delimiter)) {
      usage('Choose --delimiter auto, comma, semicolon or tab.');
    }
    const columnsPerPage = limit(values, 'columns-per-page', 8, 2) ?? (landscape ? 7 : 5);
    const repeatColumns = limit(values, 'repeat-columns', columnsPerPage - 1, 0);
    table = { delimiter, ...(column && { columns: column }), title, compact, theme, paper,
      orientation: landscape ? 'landscape' : 'portrait', columnsPerPage, repeatColumns };
  }
  const input = positionals[0];
  if (values['asset-root']) {
    if (input === '-') usage('--asset-root requires a local HTML file.');
    if (values.asset || values.font) usage('Choose --asset-root or explicit --asset and --font mappings.');
  }
  if (input === '-' && (!values.output || process.stdin.isTTY)) usage(`Pipe ${kind} to stdin and supply --output.`);
  const output = values.output ?? (input.replace(ext, '') + '.pdf');
  if (output === '-') {
    if (process.stdout.isTTY) usage('Redirect stdout to a file or pipe.');
    if (values.force) usage('--force requires a PDF file.');
  } else if (!/\.pdf$/i.test(output)) usage('The output filename must end in .pdf.');
  const { isolation } = values;
  if (isolation !== undefined && isolation !== 'worker' && isolation !== 'process') {
    usage('Choose --isolation worker or --isolation process.');
  }
  // The Wasm adapter parses page counts as usize on wasm32. Node timers
  // use a signed 32-bit delay. Reject invalid input before reading stdin.
  const limits = { isolation, maxPages: limit(values, 'max-pages', 0xffffffff),
    timeoutMs: limit(values, 'timeout-ms', 0x7fffffff) };
  return { ...values, input, output, limits, table, command, kind };
}

async function readInputs(request) {
  const { input, css, asset = [], font = [], command, kind } = request;
  if (request['asset-root']) {
    return require('./file-input.cjs').readProject(input, { assetRoot: request['asset-root'], cssFile: css });
  }
  const files = [];
  let sourceBytes = 0, assetBytes = 0;
  async function load(path, text = false, stdin = false) {
    if (!stdin) {
      const info = await stat(path, { bigint: true });
      if (!info.isFile()) usage('Expected a regular file at ' + path + '.');
      files.push(info);
    }
    const parts = [];
    for await (const chunk of stdin ? process.stdin : createReadStream(path)) {
      if (text) sourceBytes += chunk.length;
      else assetBytes += chunk.length;
      if (sourceBytes > sourceLimit) usage(`${kind} and CSS together exceed ${sourceLimit} bytes.`);
      if (assetBytes > assetLimit) usage(`Fonts and assets together exceed ${assetLimit} bytes.`);
      parts.push(chunk);
    }
    const bytes = Buffer.concat(parts);
    return text ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes;
  }
  const source = await load(input, true, input === '-');
  const styles = css ? await load(css, true) : '';
  const fonts = [], assets = Object.create(null);
  for (const path of font) fonts.push({ name: basename(path), data: await load(path) });
  for (const pair of asset) {
    const eq = pair.indexOf('=');
    if (eq < 1 || eq === pair.length - 1) usage('Use --asset NAME=FILE.');
    const name = pair.slice(0, eq);
    if (Object.hasOwn(assets, name)) usage('Duplicate asset name ' + name + '.');
    assets[name] = await load(pair.slice(eq + 1));
  }
  if (command === 'csv') {
    const { prepareCsv } = require('../dist/table.cjs');
    try {
      return { files, job: prepareCsv(source, { ...request.table, css: styles }) };
    } catch (error) {
      usage(error.message);
    }
  }
  if (command === 'render') return { files, job: { html: source, css: styles, assets, fonts } };

  const { prepareMarkdown, prepareMarkdownWithMath } = require('../dist/markdown.cjs');
  const prepare = request.math ? prepareMarkdownWithMath : prepareMarkdown;
  const { document, skippedImages } = await prepare(source, {
    theme: request.theme, paper: request.paper, css: styles, images: assets, font: fonts[0],
  });
  if (skippedImages) {
    const message = `Unmapped Markdown images: ${skippedImages}. Supply local PNG or JPEG files with --asset NAME=FILE.`;
    if (request['strict-images']) throw new Error(message);
    console.warn('fullbleed [WARNING] ' + message + ' Printing labels instead.');
  }
  return { files, job: document };
}

async function writeNew(path, pdf, mode) {
  const handle = await open(path, 'wx', mode);
  try {
    try { await handle.writeFile(pdf); } finally { await handle.close(); }
  } catch (error) {
    await unlink(path);
    throw error;
  }
}

async function writePdf(output, force, files, pdf) {
  if (output === '-') {
    await new Promise((accept, reject) => {
      process.stdout.once('error', reject);
      process.stdout.write(pdf, err => err ? reject(err) : accept());
    });
    return;
  }
  if (!force) {
    try {
      await writeNew(output, pdf);
    } catch (error) {
      if (error.code === 'EEXIST') usage(output + ' exists. Choose another name or pass --force.');
      throw error;
    }
    return;
  }
  const old = await lstat(output, { bigint: true }).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (old && (!old.isFile() || files.some(f => f.dev === old.dev && f.ino === old.ino))) {
    usage('Refusing to replace an input, link or non-file.');
  }
  const temp = join(dirname(resolve(output)), '.fullbleed-' + randomUUID() + '.tmp');
  await writeNew(temp, pdf, old ? Number(old.mode & 0o777n) : 0o666);
  try {
    await rename(temp, output);
  } catch (error) {
    await unlink(temp);
    throw error;
  }
}

async function main([command, ...args]) {
  if (!command || ['-h', '--help', 'help'].includes(command)
      || ((command === 'demo' || Object.hasOwn(commands, command)) && args.length === 1 && ['-h', '--help'].includes(args[0]))) {
    return console.log(help);
  }
  if (['--version', '-v'].includes(command)) return console.log(`fullbleed ${version} (engine ${engineVersion})`);
  if (command === 'demo') {
    if (args.length > 1 || args[0]?.startsWith('-')) usage('Pass at most one new demo directory.');
    return demo(args[0]);
  }
  if (!Object.hasOwn(commands, command)) usage('Choose demo, render, markdown or csv.');
  const request = parseRender(args, command);
  const { files, job } = await readInputs(request);
  const source = request.tailwind ? await require('../dist/tailwind.cjs').prepareTailwind(job) : job;
  const { pdf, pages } = await renderPdf({ ...source, ...request.limits });
  await writePdf(request.output, request.force, files, pdf);
  if (request.output !== '-') console.log(`${request.output} · ${pages} page${pages === 1 ? '' : 's'} · ${pdf.length} bytes`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(`fullbleed [${error.code || 'ERROR'}] ${error.message}`);
  process.exitCode = error.code === 'USAGE' || error.code?.startsWith('ERR_PARSE_ARGS') ? 2 : 1;
});

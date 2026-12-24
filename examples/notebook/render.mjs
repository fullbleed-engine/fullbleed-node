// SPDX-License-Identifier: MIT
import { open, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import MarkdownIt from 'markdown-it';
import { renderPdf } from 'fullbleed';
import { compose, limit, readNotebook } from './notebook.mjs';

const [source = 'harbor.ipynb', output, ...extra] = process.argv.slice(2);
const target = output ?? source.replace(/\.ipynb$/i, '.pdf');
if (extra.length || extname(source).toLowerCase() !== '.ipynb' || extname(target).toLowerCase() !== '.pdf') {
  throw new Error('Run node render.mjs input.ipynb [new-file.pdf]');
}
const settings = JSON.parse(await readFile(new URL('./settings.json', import.meta.url), 'utf8'));
const file = await open(source, 'r');
let book;
try {
  const stat = await file.stat();
  if (!stat.isFile() || stat.size > limit) throw new Error('Choose an .ipynb file up to 8 MiB.');
  book = readNotebook(await file.readFile());
} finally { await file.close(); }
const { job, notices, summary } = compose(MarkdownIt, book, settings);
for (const message of notices) console.warn(message);
const css = await readFile(new URL('./print.css', import.meta.url), 'utf8');
const result = await renderPdf({ ...job, css: css.replace('PAPER_SIZE', settings.paper ?? 'A4'), isolation: 'process' });
await writeFile(target, result.pdf, { flag: 'wx' });
console.log(JSON.stringify({ target, pages: result.pages, ...summary, notices, engine: result.engineVersion }));

// SPDX-License-Identifier: MIT
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';

const file = path => new URL(path, import.meta.url);
const assets = {};
for (const name of await readdir(file('assets/'))) {
  if (/^frame-\d{2}\.jpg$/.test(name)) assets[name] = await readFile(file('assets/' + name));
}
const { pdf, pages } = await renderPdf({
  html: await readFile(file('sheet.html'), 'utf8'),
  css: await readFile(file('print.css'), 'utf8'),
  assets, defaultStyles: false, maxPages: 12, isolation: 'process', timeoutMs: 100_000,
});
await writeFile(file('sheet-node.pdf'), pdf);
console.log('Wrote sheet-node.pdf with', pages, 'page(s).');

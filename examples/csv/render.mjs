// SPDX-License-Identifier: MIT
import { readFile, stat, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { maxBytes, parseTable, replaceRows, report } from './table.mjs';

const file = path => new URL(path, import.meta.url);
let data = JSON.parse(await readFile(file('data.json'), 'utf8'));
if (process.argv[2]) {
  const input = process.argv[2];
  if ((await stat(input)).size > maxBytes) throw new Error('Use a CSV up to 1 MiB.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(input));
  data = replaceRows(data, parseTable(text, 'comma'));
}
const { pdf, pages } = await renderPdf({
  html: report(data), css: await readFile(file('print.css'), 'utf8'),
  defaultStyles: false, maxPages: 24, isolation: 'process', timeoutMs: 100_000,
});
await writeFile(file('report-node.pdf'), pdf);
console.log('Wrote report-node.pdf with', pages, 'page(s).');

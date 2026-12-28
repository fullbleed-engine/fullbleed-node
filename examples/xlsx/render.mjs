// SPDX-License-Identifier: MIT
import { readFile, stat, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { prepareTable } from 'fullbleed/table';
import * as XLSX from 'xlsx';
import { maxBytes, readWorkbook, selectTable } from './workbook.mjs';
import { report } from './report.mjs';

const [input, output = 'report.pdf'] = process.argv.slice(2);
const json = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
const settings = await json('settings.json');
let data;
if (input) {
  if (!/\.xlsx$/i.test(input) || (await stat(input)).size > maxBytes) {
    throw new Error('Choose an .xlsx workbook up to 5 MB.');
  }
  const sheets = readWorkbook(XLSX, await readFile(input));
  data = selectTable(sheets.find(s => s.name === settings.sheet), settings);
} else {
  data = await json('data.json');
}

const document = report(prepareTable, data, settings);
const result = await renderPdf({ ...document, maxPages: 32, timeoutMs: 30_000 });
if (result.missingGlyphs) throw new Error('Missing characters. Register a font covering this sheet before printing.');
await writeFile(output, result.pdf, { flag: 'wx' });
console.log(JSON.stringify({ output, rows: data.rows.length, pages: result.pages, formulas: data.formulas }));

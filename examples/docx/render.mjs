// SPDX-License-Identifier: MIT
import { readFile, stat, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { renderPdf } from 'fullbleed';
import { maxBytes } from './archive.mjs';
import { readDocx } from './docx.mjs';
import { stylesheet } from './layout.mjs';

const [input = 'alder-island.docx', output = 'print.pdf'] = process.argv.slice(2);
try {
  if (!/\.docx$/i.test(input) || !/\.pdf$/i.test(output)) {
    throw new Error('Usage: node render.mjs source.docx output.pdf');
  }
  const info = await stat(input);
  if (!info.isFile() || info.size > maxBytes) throw new Error('Choose a .docx file up to 8 MiB.');
  const options = JSON.parse(await readFile(new URL('./settings.json', import.meta.url), 'utf8'));
  const { html, assets, notices } = await readDocx(await readFile(input),
    (part, size) => inflateRawSync(part, { maxOutputLength: Math.max(size, 1) }));
  for (const message of notices) console.warn('Review:', message);
  const result = await renderPdf({ html, assets, css: stylesheet(options), maxPages: 50 });
  await writeFile(output, result.pdf, { flag: 'wx' });
  console.log('Saved', output, '(' + result.pages + (result.pages === 1 ? ' page)' : ' pages)'));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Choose a new PDF name. The previous file is unchanged.' : error.message);
  process.exitCode = 1;
}

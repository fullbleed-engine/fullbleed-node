// SPDX-License-Identifier: MIT
import { readFile, stat, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { documentFor, maxBytes, merge, parse, plan } from './labels.mjs';

const file = name => new URL(name, import.meta.url);
const data = JSON.parse(await readFile(file('data.json'), 'utf8'));
if (process.argv.length > 3) throw new Error('Run node render.mjs with at most one CSV or TSV path.');
const input = process.argv[2];
if (input) {
  if ((await stat(input)).size > maxBytes) throw new Error('Use up to 1 MiB of UTF-8 text.');
  const text = new TextDecoder('utf-8', { fatal:true }).decode(await readFile(input));
  data.addresses = merge(parse(text), data.template);
}
const layout = plan(data);
const result = await renderPdf({
  ...documentFor(layout), defaultStyles:false, maxPages:21,
  timeoutMs:100_000, isolation:'process',
});
if (result.missingGlyphs || result.pages !== layout.pages.length) throw new Error('Unexpected glyphs or page count.');
await writeFile(file('mail.pdf'), result.pdf);
console.log('Wrote mail.pdf with', data.addresses.length * data.copies, 'labels on', result.pages, 'sheet(s).');

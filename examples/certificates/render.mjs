// SPDX-License-Identifier: MIT
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderPdf } from 'fullbleed';
import { checked, documentFor, plan } from './certificate.mjs';
import metrics from './metrics.mjs';

const layout = plan(JSON.parse(await readFile('certificates.json', 'utf8')), metrics);
const args = process.argv.slice(2);
if (args.some(a => a !== '--separate')) throw new Error('Use npm run render or npm run render -- --separate');
const separate = args.includes('--separate');
const folder = separate ? 'individual' : 'combined';
// Refuse to overwrite an existing set, even if a previous run was interrupted.
await mkdir(folder);
async function render(file, index) {
  const result = await renderPdf({ ...documentFor(layout, index), isolation: 'process' });
  checked(result, separate ? 1 : layout.people.length);
  await writeFile(join(folder, file), result.pdf, { flag: 'wx' });
}
if (separate) {
  for (const [index, person] of layout.people.entries()) await render(person.filename, index);
} else {
  await render('certificates.pdf');
}
console.log(`Wrote ${layout.people.length} certificates to ${folder}/.`);

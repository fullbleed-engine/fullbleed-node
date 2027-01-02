// SPDX-License-Identifier: MIT
import { copyFile, cp, readFile, writeFile } from 'node:fs/promises';
import { samples } from './sample.mjs';

const pdfjs = 'node_modules/pdfjs-dist/';
const source = await readFile('index.html', 'utf8');
await writeFile('site/index.html', process.argv.includes('--hosted') ? source : source.replace(
  'href="compare-project.zip" download', 'href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/compare"'
).replace('Source ZIP ↓', 'Source ↗'));
for (const file of ['style.css', 'mark.svg', 'compare.js', 'app.js',
  'estimate.js', 'reader.js', 'report.js', 'pairing.js', 'raster.js', 'LICENSE']) {
  await copyFile(file, 'site/' + file);
}
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(pdfjs + dir, 'site/' + dir, { recursive: true });
}
await copyFile(pdfjs + 'build/pdf.min.mjs', 'site/pdf.js');
await copyFile(pdfjs + 'build/pdf.worker.min.mjs', 'site/pdf.worker.js');
await copyFile(pdfjs + 'LICENSE', 'site/pdfjs-LICENSE.txt');
await samples('site');

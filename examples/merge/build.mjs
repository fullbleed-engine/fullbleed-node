// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { renderPdf } from 'fullbleed';
import { copyFile, cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { samples } from './sample.mjs';
import { mergePdfs } from './merge.mjs';
import { cover } from './cover.mjs';

const hosted = process.argv.includes('--hosted');
const source = await readFile('index.html', 'utf8');
await writeFile('site/index.html', hosted ? source : source.replace(
  'href="merge-project.zip" download', 'href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/merge"'
).replace('Source ZIP ↓', 'Source ↗'));
for (const file of ['style.css', 'mark.svg']) {
  await copyFile(file, 'site/' + file);
}
await build({
  entryPoints: ['app.js'], bundle: true, format: 'esm', external: ['./pdf.js', './fullbleed/client.js'],
  outfile: 'site/app.js', legalComments: 'eof',
});
const result = await build({
  metafile: true, entryPoints: ['join-worker.js'], bundle: true, format: 'esm',
  outfile: 'site/worker.js', minify: true, legalComments: 'eof',
});

const pdfjs = 'node_modules/pdfjs-dist';
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(pdfjs + '/' + folder, 'site/' + folder, { recursive: true });
}
await copyFile(pdfjs + '/build/pdf.min.mjs', 'site/pdf.js');
await copyFile(pdfjs + '/build/pdf.worker.min.mjs', 'site/pdf.worker.js');

const packages = new Set([pdfjs, 'node_modules/fullbleed']);
for (const name of Object.keys(result.metafile.inputs)) {
  const path = name.split('/'), start = path.lastIndexOf('node_modules') + 1;
  if (!start) continue;
  packages.add(path.slice(0, start + (path[start].startsWith('@') ? 2 : 1)).join('/'));
}
const licenses = [await readFile('LICENSE', 'utf8')];
for (const dir of [...packages].sort()) {
  const files = (await readdir(dir)).filter(name => /^licen[sc]e\b/i.test(name));
  if (!files.length) throw new Error('Missing license in ' + dir);
  for (const file of files.sort()) licenses.push(dir + '\n\n' + await readFile(dir + '/' + file, 'utf8'));
}
await writeFile('site/licenses.txt', licenses.join('\n\n'));

const parts = await samples();
for (const part of parts) await writeFile('site/' + part.file, part.bytes);
const sample = await mergePdfs(parts, { title: 'Pacific Headlands', renderPdf });
await writeFile('site/sample.pdf', sample.pdf);

// The preview is rendered with the same HTML template as the printed contents.
const layout = cover(sample);
const { previews } = await renderPdf({
  html: `<aside>Fullbleed<h2>Merge PDFs</h2><p>Arrange your pages.<br>Add a clickable index.</p>
  <div>Runs in your browser</div></aside><main>${layout.html}</main>`,
  css: layout.css + `@page { size: 1200pt 630pt; margin: 0 }
    body { background: #0c302a; color: #fcfaf3 }
    aside,main { position: absolute }
    aside { left: 66pt; top: 64pt; font: bold 35pt Inter }
    main { left: 745pt; top: 46pt; color: #123d37; transform-origin: top left; transform: scale(0.70) }
    h2 { font: 85pt 'DM Serif Display'; margin: 93pt 0 24pt }
    aside p { position: static; font: 37pt Inter; line-height: 52pt; margin: 0 }
    aside div { color: #ffb160; font: 28pt Inter; margin-top: 84pt }`,
  maxPages: 1, previewDpi: 72,
});
await writeFile('site/preview.png', previews[0]);

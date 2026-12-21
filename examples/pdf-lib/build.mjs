// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { original } from './original.mjs';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';

const result = await build({
  metafile: true, entryPoints: ['app.js'], bundle: true, format: 'esm', external: ['./pdf.js'],
  outfile: 'site/app.js', minify: true, legalComments: 'eof',
  define: {
    PROJECT_URL: JSON.stringify(process.argv.includes('--hosted') ? './pdf-lib-project.zip'
      : 'https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/pdf-lib-project.zip'),
  },
});
for (const name of ['index.html', 'screen.css']) await copyFile(name, 'site/' + name);

// Only the demo needs the preview renderer. The Node helper never imports it.
await writeFile('site/original.pdf', await original());
await copyFile('node_modules/pdfjs-dist/build/pdf.min.mjs', 'site/pdf.js');
await copyFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'site/worker.js');

const packages = new Set(['node_modules/pdfjs-dist']);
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

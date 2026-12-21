// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

const hosted = process.argv.includes('--hosted');
const result = await build({
  metafile: true,
  entryPoints: ['app.jsx'], bundle: true, format: 'esm', jsx: 'automatic',
  outfile: 'site/app.js', minify: true, legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    PROJECT_URL: JSON.stringify(hosted ? './table-project.zip'
      : 'https://fullbleed-engine.github.io/fullbleed-node/table/table-project.zip'),
  },
});
for (const name of ['index.html', 'screen.css']) await copyFile(name, 'site/' + name);

// Keep license texts for the packages in the actual browser bundle.
const packages = new Set();
for (const name of Object.keys(result.metafile.inputs)) {
  const part = name.split('node_modules/').at(-1);
  if (part !== name) packages.add(part.split('/').slice(0, part.startsWith('@') ? 2 : 1).join('/'));
}
const licenses = [await readFile('LICENSE', 'utf8')];
for (const name of [...packages].sort()) {
  const text = await readFile('node_modules/' + name + '/LICENSE', 'utf8');
  licenses.push(name + '\n\n' + text);
}
await writeFile('site/licenses.txt', licenses.join('\n\n'));

// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';

const result = await build({
  metafile: true, entryPoints: ['app.jsx'], bundle: true, format: 'esm', jsx: 'automatic',
  outfile: 'site/app.js', minify: true, legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    PROJECT_URL: JSON.stringify(process.argv.includes('--hosted') ? './recharts-project.zip'
      : 'https://fullbleed-engine.github.io/fullbleed-node/recharts/recharts-project.zip'),
  },
});
for (const name of ['index.html', 'screen.css']) await copyFile(name, 'site/' + name);

// Include notices from the modules actually bundled, including vendored d3 modules.
const packages = new Set();
for (const name of Object.keys(result.metafile.inputs)) {
  const path = name.split('/'), start = path.lastIndexOf('node_modules') + 1;
  if (!start) continue;
  const vendor = path.indexOf('lib-vendor', start);
  packages.add(path.slice(0, vendor >= 0 ? vendor + 2 : start + (path[start].startsWith('@') ? 2 : 1)).join('/'));
}
const licenses = [await readFile('LICENSE', 'utf8')];
for (const dir of [...packages].sort()) {
  const files = (await readdir(dir)).filter(name => /^licen[sc]e\b/i.test(name));
  if (!files.length) throw new Error('Missing license in ' + dir);
  for (const file of files.sort()) licenses.push(dir + '\n\n' + await readFile(dir + '/' + file, 'utf8'));
}
await writeFile('site/licenses.txt', licenses.join('\n\n'));

// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';

const hosted = process.argv.includes('--hosted');
const bundle = await build({
  entryPoints: ['app.tsx'], bundle: true, jsx: 'automatic', format: 'esm',
  minify: true, outfile: 'site/app.js', metafile: true, legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    PROJECT_URL: JSON.stringify(hosted ? './mui-grid-project.zip'
      : 'https://fullbleed-engine.github.io/fullbleed-node/mui/mui-grid-project.zip'),
  },
});
for (const name of ['index.html', 'screen.css', 'gridPdf.ts']) await copyFile(name, 'site/' + name);

// Include the license for every package shipped in the browser bundle.
const packages = new Set();
for (const path of Object.keys(bundle.metafile.inputs)) {
  const match = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) packages.add(match[1]);
}
const notices = [await readFile('LICENSE', 'utf8')];
for (const dir of [...packages].sort()) {
  const { name, version } = JSON.parse(await readFile(dir + '/package.json', 'utf8'));
  const file = (await readdir(dir)).find(s => /^licen[cs]e(\.txt|\.md)?$/i.test(s));
  if (!file) throw new Error('Missing license for ' + name);
  notices.push(name + ' ' + version + '\n\n' + await readFile(dir + '/' + file, 'utf8'));
}
await writeFile('site/licenses.txt', notices.join('\n\n'));

// Keep the test page separate from the files copied into the public site.
if (hosted) {
  await build({
    entryPoints: ['probe.tsx'], bundle: true, jsx: 'automatic', format: 'esm',
    outfile: 'test-site/app.js', define: { 'process.env.NODE_ENV': '"production"' },
  });
  await writeFile('test-site/index.html', '<div id="app"></div><script type="module" src="app.js"></script>');
}

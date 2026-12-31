// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';

const hosted = process.argv.includes('--hosted');
const bundle = await build({
  entryPoints: ['app.ts'], bundle: true, format: 'esm',
  minify: true, outfile: 'site/app.js', metafile: true, legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    FRUIT: JSON.stringify(await readFile('fruit.svg', 'utf8')),
    PROJECT_URL: JSON.stringify(hosted ? './ag-grid-fullbleed.zip'
      : 'https://fullbleed-engine.github.io/fullbleed-node/ag-grid/ag-grid-fullbleed.zip'),
  },
});
for (const name of ['index.html', 'screen.css', 'fruit.svg', 'agGridPdf.ts']) await copyFile(name, 'site/' + name);

const fonts = './node_modules/fullbleed/assets/fonts/';
for (const file of ['DMSerifDisplay-Regular.ttf', 'Inter-Variable.ttf']) {
  await copyFile(fonts + file, 'site/' + file);
}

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
for (const file of ['DMSerifDisplay-OFL.txt', 'Inter-OFL.txt']) notices.push(await readFile(fonts + file, 'utf8'));
await writeFile('site/licenses.txt', notices.join('\n\n'));

// Keep the test page separate from the files copied into the public site.
if (hosted) {
  await build({
    entryPoints: ['probe.ts'], bundle: true, format: 'esm',
    outfile: 'test-site/app.js', define: { 'process.env.NODE_ENV': '"production"' },
  });
  await writeFile('test-site/index.html', '<div id="app"></div><script type="module" src="app.js"></script>');
}

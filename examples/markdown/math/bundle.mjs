// SPDX-License-Identifier: MIT
import { deepStrictEqual } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { outputFiles, metafile } = await build({
  entryPoints: ['math.mjs'], platform: 'browser', target: 'es2022', format: 'esm',
  // The TeX font has a fixed glyph set. Do not ship the default second font
  // and its dynamic font loaders alongside the one used for printing.
  alias: { '#default-font/svg/default.js': '@mathjax/mathjax-tex-font/mjs/svg/default.js' },
  bundle: true, write: false, minify: true, metafile: true, legalComments: 'inline',
});
const dependencies = Object.keys(metafile.inputs).filter(path => path.includes('node_modules/'))
  .map(path => path.split('node_modules/').pop().match(/^(?:@[^/]+\/)?[^/]+/)[0]);
deepStrictEqual([...new Set(dependencies)].sort(),
  ['@mathjax/mathjax-tex-font', '@mathjax/src', '@mdit/helper', '@mdit/plugin-tex']);
deepStrictEqual(Object.values(metafile.outputs).flatMap(output => output.imports), []);
const licenses = await Promise.all(['NOTICE.txt', 'node_modules/@mathjax/src/LICENSE',
  'node_modules/@mdit/helper/LICENSE', 'node_modules/@mdit/plugin-tex/LICENSE']
  .map(path => readFile(path, 'utf8')));
const notices = licenses.join('\n\n').replaceAll('\r\n', '\n');
if (process.argv.includes('--notices')) process.stdout.write(notices);
else {
  // The exported offline project receives the same module, licenses included.
  process.stdout.write('/*!\n' + notices.replaceAll('*/', '* /') + '\n*/\n');
  process.stdout.write(outputFiles[0].contents);
}

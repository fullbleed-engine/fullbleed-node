// SPDX-License-Identifier: MIT
import { deepStrictEqual } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

// Build the same self-contained converter for npm and the web editor. Resolve
// modules and notices from the lockfile of the calling project.
export async function buildEquations(root) {
  const { outputFiles, metafile } = await build({
    absWorkingDir: root,
    stdin: { contents: await readFile(new URL('./math.mjs', import.meta.url), 'utf8'),
      resolveDir: root, sourcefile: 'math.mjs' },
    platform: 'browser', target: 'es2022', format: 'esm',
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
  const licenses = await Promise.all([
    readFile(new URL('./NOTICE.txt', import.meta.url), 'utf8'),
    ...['@mathjax/src', '@mdit/helper', '@mdit/plugin-tex']
      .map(name => readFile(join(root, 'node_modules', name, 'LICENSE'), 'utf8')),
  ]);
  const notices = licenses.join('\n\n').replaceAll('\r\n', '\n');
  // Keep the notices inside each offline copy, even when exported on its own.
  const header = '/*!\n' + notices.replaceAll('*/', '* /') + '\n*/\n';
  return { notices, module: Buffer.concat([Buffer.from(header), outputFiles[0].contents]) };
}

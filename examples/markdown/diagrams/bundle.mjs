// SPDX-License-Identifier: MIT
import { deepStrictEqual } from 'node:assert';
import { build } from 'esbuild';

const { outputFiles, metafile } = await build({
  entryPoints: ['diagrams.mjs'], platform: 'browser', target: 'es2022', format: 'esm',
  // ELK checks for a worker global at import time. Keep its synchronous,
  // in-process layout adapter inside our existing Markdown worker.
  // beautiful-mermaid temporarily replaces the timer and writes to self.
  // Scope those operations to the bundle. WorkerGlobalScope.self is read-only.
  define: { self: 'undefined', global: 'globalThis', globalThis: 'diagramScope', setTimeout: 'diagramScope.setTimeout' },
  bundle: true, write: false, minify: true, metafile: true, legalComments: 'inline',
  banner: { js: '/*! See diagram-notices.txt for licenses and corresponding sources. */\n' +
    'const diagramScope = { setTimeout: globalThis.setTimeout.bind(globalThis) };' },
});
// Keep third-party notices in sync with the code served to the browser.
const dependencies = Object.keys(metafile.inputs)
  .filter(path => path.includes('node_modules/'))
  .map(path => path.split('node_modules/').pop().split('/')[0]);
deepStrictEqual([...new Set(dependencies)].sort(), ['beautiful-mermaid', 'elkjs', 'entities', 'saxes', 'xmlchars']);
deepStrictEqual(Object.values(metafile.outputs).flatMap(output => output.imports), []);
process.stdout.write(outputFiles[0].contents);

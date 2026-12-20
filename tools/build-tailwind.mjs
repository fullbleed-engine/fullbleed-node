// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

// Separate entry point so normal HTML, JSX, and worker builds never load the compiler.
export async function buildTailwind(root) {
  const entries = {};
  const dependencies = new Set();
  async function emit(name, bytes) {
    const path = 'dist/' + name;
    await writeFile(join(root, path), bytes);
    entries[path] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  const result = await build({
    absWorkingDir: root, entryPoints: ['tailwind/index.js'], outfile: 'dist/tailwind.js',
    loader: { '.css': 'text' }, define: { 'process.env.NODE_ENV': '"production"' },
    platform: 'browser', target: 'es2022', format: 'esm', bundle: true, minify: true,
    legalComments: 'inline', write: false, metafile: true,
  });
  assert.equal(result.outputFiles.length, 1);
  for (const output of Object.values(result.metafile.outputs)) {
    assert.deepEqual(output.imports, [], 'The Tailwind entry must work offline');
  }
  for (const file of Object.keys(result.metafile.inputs)) {
    if (file.startsWith('node_modules/')) dependencies.add(file.match(/^.*node_modules\/[^/]+/)[0]);
  }
  await emit('tailwind.js', result.outputFiles[0].contents);
  // Keep a single copy of the compiler. Older Node 22 versions need import() to load ESM.
  await emit('tailwind.cjs', Buffer.from(
    "exports.prepareTailwind = async input => (await import('./tailwind.js')).prepareTailwind(input);\n"));
  await emit('tailwind.d.cts', await readFile(join(root, 'src/tailwind.d.ts')));
  const notices = [], names = [];
  for (const path of [...dependencies].sort()) {
    const dir = join(root, path);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    names.push(pkg.name);
    const text = await readFile(join(dir, 'LICENSE'), 'utf8');
    notices.push(pkg.name + ' ' + pkg.version + '\n\n' + text.trim());
  }
  assert.deepEqual(names.sort(), ['entities', 'parse5', 'tailwindcss'], 'Review Tailwind dependency licenses');
  await emit('TAILWIND_NOTICES.txt', Buffer.from(notices.join('\n\n') + '\n'));
  return entries;
}

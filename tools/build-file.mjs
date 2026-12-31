// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

// Loaded only when the caller opts in to reading a local document tree.
export async function buildFileParser(root) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['file/references.js'], outfile: 'dist/file-parser.cjs',
    platform: 'node', target: 'node22', format: 'cjs', bundle: true, minify: true,
    legalComments: 'inline', write: false, metafile: true,
  });
  assert.equal(result.outputFiles.length, 1);
  for (const output of Object.values(result.metafile.outputs)) assert.deepEqual(output.imports, []);
  const dependencies = new Set();
  for (const file of Object.keys(result.metafile.inputs)) {
    if (file.startsWith('node_modules/')) dependencies.add(file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)[0]);
  }
  const names = [], notices = [];
  for (const path of [...dependencies].sort()) {
    const dir = join(root, path);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    names.push(pkg.name);
    const license = pkg.name === '@csstools/css-tokenizer' ? 'LICENSE.md' : 'LICENSE';
    const text = await readFile(join(dir, license), 'utf8');
    notices.push(pkg.name + ' ' + pkg.version + '\n\n' + text.trim());
  }
  assert.deepEqual(names.sort(), ['@csstools/css-tokenizer', 'entities', 'parse5'], 'Review file parser dependency licenses');
  const manifest = {};
  for (const [name, bytes] of [['dist/file-parser.cjs', result.outputFiles[0].contents],
    ['dist/FILE_PARSER_NOTICES.txt', Buffer.from(notices.join('\n\n') + '\n')]]) {
    await writeFile(join(root, name), bytes);
    manifest[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  return manifest;
}

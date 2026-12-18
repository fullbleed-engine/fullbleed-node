// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

// Keep the Markdown parser out of the PDF worker and the normal entry points.
// Generate both formats from the same pinned modules and inventory their notices.
export async function buildMarkdown(root) {
  const entries = {};
  const packages = new Set();
  async function emit(name, bytes) {
    const file = 'dist/' + name;
    await writeFile(join(root, file), bytes);
    entries[file] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  for (const [format, name] of [['esm', 'markdown.js'], ['cjs', 'markdown.cjs']]) {
    const result = await build({
      absWorkingDir: root, entryPoints: ['markdown/index.js'], outfile: 'dist/' + name,
      platform: 'browser', target: 'es2022', format, bundle: true, minify: true,
      legalComments: 'inline', write: false, metafile: true,
    });
    assert.equal(result.outputFiles.length, 1);
    for (const output of Object.values(result.metafile.outputs)) {
      assert.deepEqual(output.imports, [], 'Markdown must work without runtime imports');
    }
    for (const path of Object.keys(result.metafile.inputs)) {
      if (path.startsWith('node_modules/')) {
        assert(!path.slice(13).includes('node_modules/'), 'Review nested Markdown dependencies');
        packages.add(path.split('/')[1]);
      }
    }
    await emit(name, result.outputFiles[0].contents);
  }
  await emit('markdown.d.cts', await readFile(join(root, 'src/markdown.d.ts')));
  const licenses = {
    entities: 'LICENSE', 'linkify-it': 'LICENSE', 'markdown-it': 'LICENSE',
    mdurl: 'LICENSE', 'punycode.js': 'LICENSE-MIT.txt', 'uc.micro': 'LICENSE.txt',
  };
  assert.deepEqual([...packages].sort(), Object.keys(licenses).sort(), 'Review Markdown licenses');
  const notices = [];
  for (const name of [...packages].sort()) {
    const dir = join(root, 'node_modules', name);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    const text = await readFile(join(dir, licenses[name]), 'utf8');
    notices.push(name + ' ' + pkg.version + '\n\n' + text.trim());
  }
  await emit('MARKDOWN_NOTICES.txt', Buffer.from(notices.join('\n\n') + '\n'));
  return entries;
}

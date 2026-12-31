// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyEngineProvenance } from './engine-reuse.mjs';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('dist/build.json', root), 'utf8'));
assert.equal(manifest.packageVersion, pkg.version);
assert(manifest.files['dist/file-parser.cjs'] && manifest.files['dist/FILE_PARSER_NOTICES.txt'], 'Missing local file parser.');
const starter = JSON.parse(await readFile(new URL('examples/cloudflare/package.json', root), 'utf8'));
assert.equal(starter.dependencies.fullbleed, pkg.version, 'Update the Workers starter before packing.');
assert.equal(manifest.engineVersion, pkg.fullbleed.engineVersion);
assert.deepEqual(manifest.engineFeatures, ['svg_raster']);
await verifyEngineProvenance(fileURLToPath(root), manifest, pkg);
const notices = await readFile(new URL('dist/THIRD_PARTY_NOTICES.txt', root), 'utf8');
for (const family of ['Liberation', 'NotoSans', 'NotoSansMath', 'NotoSansSymbols', 'NotoSansSymbols2']) {
  const path = `dist/preview-font-notices/LICENSE-${family}.txt`;
  assert(manifest.files[path], `Preview font license is absent from the build manifest: ${path}`);
  assert(notices.includes(await readFile(new URL(path, root), 'utf8')), `Browser notices omit ${family}`);
}
for (const [name, expected] of Object.entries(manifest.files)) {
  const bytes = await readFile(new URL(name, root));
  assert.equal(bytes.length, expected.bytes, name);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, name);
}
assert.equal((await readFile(new URL('src/index.d.ts', root), 'utf8')).replaceAll('./batch.js', './batch.cjs'),
  await readFile(new URL('dist/index.d.cts', root), 'utf8'));
assert.deepEqual(await readFile(new URL('src/batch.d.ts', root)), await readFile(new URL('dist/batch.d.cts', root)));
assert.deepEqual(await readFile(new URL('src/ui.d.ts', root)), await readFile(new URL('dist/ui.d.cts', root)));
assert.deepEqual(await readFile(new URL('src/react-server.d.ts', root)), await readFile(new URL('dist/react-server.d.cts', root)));
assert.equal((await readFile(new URL('src/jsx-runtime.d.ts', root), 'utf8')).replaceAll('./ui.js', './ui.cjs'),
  await readFile(new URL('dist/jsx-runtime.d.cts', root), 'utf8'));
assert.deepEqual(await readFile(new URL('src/markdown.d.ts', root)), await readFile(new URL('dist/markdown.d.cts', root)));
for (const file of ['markdown.js', 'markdown.cjs', 'markdown-math.mjs', 'markdown.d.cts', 'MARKDOWN_NOTICES.txt']) {
  assert(manifest.files['dist/' + file], 'Missing Markdown build output: ' + file);
}
assert(manifest.files['dist/angular.js'] && manifest.files['dist/angular.d.ts'], 'Missing Angular entry point.');
assert.match(await readFile(new URL('dist/angular.js', root), 'utf8'), /ɵɵngDeclareDirective\(/, 'Publish partial Angular declarations.');
assert(manifest.files['dist/ui.js'], 'Browser component module must be recorded in the build');
assert(manifest.files['dist/jsx-runtime.js'], 'Browser JSX runtime must be recorded in the build');
assert.deepEqual(await readFile(new URL('src/table.d.ts', root)), await readFile(new URL('dist/table.d.cts', root)));
assert(manifest.files['dist/table.js'] && manifest.files['dist/table.cjs'] && manifest.files['dist/table.d.cts'], 'Missing table build outputs.');
assert.deepEqual(await readFile(new URL('src/tiptap.d.ts', root)), await readFile(new URL('dist/tiptap.d.cts', root)));
assert.deepEqual(await readFile(new URL('src/quill.d.ts', root)), await readFile(new URL('dist/quill.d.cts', root)));
assert(manifest.files['dist/tiptap.js'] && manifest.files['dist/tiptap.cjs'] && manifest.files['dist/tiptap.d.cts'], 'Missing tiptap build outputs.');
assert(manifest.files['dist/quill.js'] && manifest.files['dist/quill.cjs'] && manifest.files['dist/quill.d.cts'], 'Missing quill build outputs.');
assert(manifest.files['dist/cloudflare.js'], 'Workers adapter must be recorded in the build');
assert(manifest.files['dist/button.js'], 'Build the hosted PDF button before packing.');
for (const file of ['dist/download.js', 'dist/download-dev.js', 'dist/download-notices.txt']) {
  assert(manifest.files[file], `Build the download entry before packing: ${file}`);
}
const credits = await readFile(new URL('dist/download-notices.txt', root), 'utf8');
assert(credits.includes(notices) && credits.includes('@bjorn3/browser_wasi_shim'));
for (const file of ['LICENSE', ...Object.keys(manifest.files).filter(file => file.endsWith('-OFL.txt'))]) {
  assert(credits.includes(await readFile(new URL(file, root), 'utf8')), `Download notices omit ${file}`);
}
const browser = JSON.parse(await readFile(new URL('dist/browser/asset-manifest.json', root), 'utf8'));
assert.equal(browser.packageVersion, pkg.version);
assert.equal(browser.engineVersion, pkg.fullbleed.engineVersion);
assert.deepEqual(browser.engineFeatures, manifest.engineFeatures);
for (const record of Object.values(browser.files)) {
  const bytes = await readFile(new URL(record.source, root));
  assert.equal(bytes.length, record.bytes, record.source);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256, record.source);
}
const wasm = await readFile(new URL('dist/engine.wasm', root));
let cursor = 8, memoryMaximum;
const leb = () => {
  let value = 0, shift = 0, byte;
  do { byte = wasm[cursor++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128);
  return value;
};
while (cursor < wasm.length) {
  const section = wasm[cursor++], length = leb(), end = cursor + length;
  if (section === 5) {
    assert.equal(leb(), 1);
    const flags = leb(); leb();
    assert.equal(flags, 1, 'Expected an unshared memory with an explicit maximum');
    memoryMaximum = leb() * 65536;
  }
  cursor = end;
}
assert.equal(memoryMaximum, manifest.memoryMaximumBytes);
assert.equal(memoryMaximum, 536870912);
const module = await WebAssembly.compile(wasm);
assert(WebAssembly.Module.imports(module).every(i => i.module === 'wasi_snapshot_preview1' && !i.name.startsWith('sock_')));

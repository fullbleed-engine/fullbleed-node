// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
// The classic script embeds the worker code so a page on a different
// origin can use it without hosting a worker or granting it page access.
async function buildButton(root, define, fonts) {
  async function bundle(file, values) {
    const result = await build({
      absWorkingDir: root, entryPoints: ['examples/button/' + file], bundle: true, write: false,
      format: 'iife', platform: 'browser', target: 'es2022', minify: true, charset: 'ascii',
      legalComments: 'inline', metafile: true, define: values,
    });
    if (Object.values(result.metafile.outputs).some(item => item.imports.length)) throw new Error('Button must be standalone.');
    return result.outputFiles[0].text;
  }
  const worker = await bundle('package-worker.js', define);
  const script = await bundle('button.js', {
    ...define, __BUTTON_WORKER__: JSON.stringify(worker), __BUTTON_HOSTED__: 'true',
    __BUTTON_VERSION__: define.__FULLBLEED_PACKAGE_VERSION__,
  });
  const licenses = [
    'Fullbleed', await readFile(join(root, 'LICENSE'), 'utf8'),
    '@bjorn3/browser_wasi_shim', await readFile(join(root, 'node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT'), 'utf8'),
    'See dist/THIRD_PARTY_NOTICES.txt and assets/fonts for the engine and font licenses.',
  ].join('\n').replaceAll('*/', '* /');
  const header = '/*!\n' + licenses + '\n*/\n';
  await writeFile(join(root, 'dist/button.js'), header + script);

  const entry = await build({
    absWorkingDir: root, entryPoints: ['src/download.js'], bundle: true, write: false,
    format: 'esm', platform: 'browser', target: 'es2022', minify: true, charset: 'ascii',
    legalComments: 'inline', metafile: true, define: { ...define, __BUTTON_WORKER__: JSON.stringify(worker) },
  });
  if (Object.values(entry.metafile.outputs).some(item => item.imports.length)) throw new Error('Unexpected download import.');
  const code = entry.outputFiles[0].text;
  const notices = licenses + '\n\n' + await readFile(join(root, 'dist/THIRD_PARTY_NOTICES.txt'), 'utf8');
  await writeFile(join(root, 'dist/download-notices.txt'), notices);
  const paths = {
    'engine.wasm': './engine.wasm',
    ...Object.fromEntries(fonts.map(name => ['fonts/' + name, '../assets/fonts/' + name])),
    notices: './download-notices.txt',
  };
  // Static URL literals let webpack and Vite emit the original binaries. Vite 7
  // optimizes dependencies into another directory in dev, so use its ?url
  // loader in browser development. Both entries share the same worker and API.
  for (const dev of [false, true]) {
    const imports = [];
    const fields = Object.entries(paths).map(([key, path], i) => {
      if (dev) imports.push(`import asset${i} from ${JSON.stringify(path + '?url')};`);
      const argument = dev ? `asset${i}` : JSON.stringify(path);
      return `    ${JSON.stringify(key)}: new URL(${argument}, import.meta.url).href`;
    });
    const files = `function __DOWNLOAD_FILES__() {\n  return {\n${fields.join(',\n')}\n  };\n}\n`;
    await writeFile(join(root, dev ? 'dist/download-dev.js' : 'dist/download.js'),
      header + imports.join('\n') + '\n' + files + code);
  }
}

export async function buildBrowser(root, manifest) {
  const output = join(root, 'dist/browser');
  await mkdir(output, { recursive: true });
  const ui = await build({ absWorkingDir: root, entryPoints: ['src/ui.js'], outfile: join(root, 'dist/ui.js'),
    bundle: true, platform: 'browser', format: 'esm', target: 'es2022', metafile: true, legalComments: 'inline' });
  if (Object.values(ui.metafile.outputs).some(item => item.imports.length)) throw new Error('UI authoring must have no runtime imports.');
  // Preserve the import: bundling a second Element class breaks mixed UI/JSX trees.
  await build({ absWorkingDir: root, entryPoints: ['src/jsx-runtime.js'], outfile: join(root, 'dist/jsx-runtime.js'),
    bundle: false, platform: 'browser', format: 'esm', target: 'es2022', legalComments: 'inline' });
  // The optional editor download resolves the same worker entry as a direct import.
  // Keep it lazy so preparing JSON in Node does not load browser assets.
  for (const entry of ['table', 'tiptap', 'quill']) {
    const external = entry !== 'table' ? ['fullbleed/download'] : [];
    const authoring = { absWorkingDir: root, entryPoints: [`src/${entry}.js`], external,
      bundle: true, legalComments: 'inline' };
    const output = await build({ ...authoring, outfile: join(root, `dist/${entry}.js`),
      platform: 'browser', format: 'esm', target: 'es2022', metafile: true });
    for (const item of Object.values(output.metafile.outputs)) {
      if (item.imports.some(ref => ref.kind !== 'dynamic-import' || !external.includes(ref.path))) {
        throw new Error(`Unexpected runtime import in ${entry} authoring.`);
      }
    }
    // Keep require() usable on early Node 22 releases without synchronous ESM support.
    await build({ ...authoring, outfile: join(root, `dist/${entry}.cjs`),
      platform: 'node', format: 'cjs', target: 'node22' });
    await writeFile(join(root, `dist/${entry}.d.cts`), await readFile(join(root, `src/${entry}.d.ts`)));
  }
  const runtimeFiles = { 'engine.wasm': manifest.files['dist/engine.wasm'] };
  for (const name of manifest.fonts) runtimeFiles['fonts/' + name] = manifest.files['assets/fonts/' + name];
  const define = {
    __FULLBLEED_PACKAGE_VERSION__: JSON.stringify(manifest.packageVersion),
    __FULLBLEED_ENGINE_VERSION__: JSON.stringify(manifest.engineVersion),
    __FULLBLEED_RUNTIME_FILES__: JSON.stringify(runtimeFiles),
    __FULLBLEED_FONT_NAMES__: JSON.stringify(manifest.fonts),
  };
  for (const [input, name] of [['browser.js', 'client.js'], ['browser-worker.js', 'worker.js']]) {
    const result = await build({ absWorkingDir: root, entryPoints: ['src/' + input],
      outfile: join(output, name), bundle: true, platform: 'browser', format: 'esm',
      target: 'es2022', legalComments: 'inline', minify: false, metafile: true, define });
    if (Object.values(result.metafile.outputs).some(item => item.imports.length)) throw new Error('Browser assets must not import external runtime modules.');
  }
  await buildButton(root, define, manifest.fonts);
  const sources = {
    'client.js': 'dist/browser/client.js', 'worker.js': 'dist/browser/worker.js',
    'engine.wasm': 'dist/engine.wasm', 'THIRD_PARTY_NOTICES.txt': 'dist/THIRD_PARTY_NOTICES.txt', 'LICENSE.txt': 'LICENSE',
  };
  for (const name of Object.keys(manifest.files)) {
    if (name.startsWith('assets/fonts/')) sources[name.slice('assets/'.length)] = name;
    if (name.startsWith('dist/preview-font-notices/')) sources[name.slice('dist/'.length)] = name;
  }
  const files = {};
  for (const [name, source] of Object.entries(sources)) {
    const data = await readFile(join(root, source));
    files[name] = { source, bytes: data.length, sha256: hash(data) };
  }
  const publicManifest = { schema: 'fullbleed.browser-assets.v1', packageVersion: manifest.packageVersion,
    engineVersion: manifest.engineVersion, engineFeatures: manifest.engineFeatures, files };
  await writeFile(join(output, 'asset-manifest.json'), JSON.stringify(publicManifest, null, 2) + '\n');
  const outputs = {};
  for (const path of ['dist/ui.js', 'dist/jsx-runtime.js', 'dist/button.js', 'dist/download.js',
    'dist/download-dev.js', 'dist/download-notices.txt', 'dist/table.js', 'dist/table.cjs', 'dist/table.d.cts',
    'dist/tiptap.js', 'dist/tiptap.cjs', 'dist/tiptap.d.cts',
    'dist/quill.js', 'dist/quill.cjs', 'dist/quill.d.cts']) {
    const bytes = await readFile(join(root, path));
    outputs[path] = { bytes: bytes.length, sha256: hash(bytes) };
  }
  for (const name of ['client.js', 'worker.js', 'asset-manifest.json']) {
    const path = 'dist/browser/' + name;
    const bytes = await readFile(join(root, path));
    outputs[path] = { bytes: bytes.length, sha256: hash(bytes) };
  }
  return outputs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const manifest = JSON.parse(await readFile(join(root, 'dist/build.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  manifest.packageVersion = pkg.version;
  if (manifest.engineVersion !== pkg.fullbleed.engineVersion) throw new Error('Build the pinned engine before browser assets.');
  Object.assign(manifest.files, await buildBrowser(root, manifest));
  await writeFile(join(root, 'dist/build.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, browser: manifest.packageVersion, engine: manifest.engineVersion }));
}

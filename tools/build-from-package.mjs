// SPDX-License-Identifier: MIT
// Rebuild JavaScript and declarations around an unchanged published Wasm engine.
// This tool never invokes Cargo, installs dependencies, or downloads artifacts.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, copyFile, readdir, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildAngular } from './build-angular.mjs';
import { buildBrowser } from './build-browser.mjs';
import { buildTailwind } from './build-tailwind.mjs';
import { buildFileParser } from './build-file.mjs';
import { buildMarkdown } from './build-markdown.mjs';
import { buildCloudflare } from './build-cloudflare.mjs';
import { engineProvenance } from './engine-reuse.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function files(root, directory, skip = new Set()) {
  const info = await lstat(join(root, directory));
  assert(info.isDirectory() && !info.isSymbolicLink(), `Expected a real build directory: ${directory}`);
  const result = [];
  for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
    const name = directory + '/' + entry.name;
    if (skip.has(name)) continue;
    assert(!entry.isSymbolicLink(), `Build input/output must not contain links: ${name}`);
    if (entry.isDirectory()) result.push(...await files(root, name, skip));
    else { assert(entry.isFile(), `Unexpected file type: ${name}`); result.push(name); }
  }
  return result.sort();
}

export async function verifyPublishedEngine(root, baselineDirectory, tarball) {
  root = resolve(root);
  baselineDirectory = resolve(baselineDirectory);
  const pin = JSON.parse(await readFile(join(root, 'tools/engine-baseline.json'), 'utf8'));
  assert.equal(pin.schema, 'fullbleed.engine-baseline.v1');
  assert.equal(hash(await readFile(tarball)), pin.tarballSha256, 'Published package checksum differs');
  const bytes = await readFile(join(baselineDirectory, 'dist/build.json'));
  assert.equal(hash(bytes), pin.buildManifestSha256, 'Published build manifest checksum differs');
  const baseline = JSON.parse(bytes);
  assert.equal(baseline.packageVersion, pin.packageVersion);
  assert.equal(baseline.engineVersion, pin.engineVersion);
  assert.equal(baseline.files['dist/engine.wasm'].sha256, pin.wasmSha256);
  assert.equal(baseline.target, 'wasm32-wasip1');
  assert.equal(baseline.memoryMaximumBytes, 536870912);
  assert.deepEqual(baseline.engineFeatures, ['svg_raster']);
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.fullbleed.engineVersion, pin.engineVersion, 'Engine version changed; published engine cannot be reused');
  assert.equal(pkg.fullbleed.adapterVersion ?? pkg.version, pin.adapterVersion, 'Rust adapter version changed');
  const inputs = await files(root, 'engine', new Set(['engine/target']));
  assert.deepEqual(inputs, Object.keys(pin.engineInputs).sort(), 'Engine input file set changed');
  for (const name of inputs) assert.equal(hash(await readFile(join(root, name))), pin.engineInputs[name], `Engine input changed: ${name}`);
  for (const [name, expected] of Object.entries(baseline.files)) {
    const data = await readFile(join(baselineDirectory, name));
    assert.equal(data.length, expected.bytes, `Published file length differs: ${name}`);
    assert.equal(hash(data), expected.sha256, `Published file checksum differs: ${name}`);
  }
  const fontFiles = Object.keys(baseline.files).filter(name => name.startsWith('assets/fonts/')).sort();
  assert.deepEqual(await files(root, 'assets/fonts'), fontFiles, 'Bundled font file set changed');
  for (const name of fontFiles) assert.equal(hash(await readFile(join(root, name))), baseline.files[name].sha256, `Bundled font changed: ${name}`);
  assert.match(pin.sourceCommit, /^[0-9a-f]{40}$/, 'Use an exact published source commit');
  const sourceRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' }).trim();
  const publishedInputs = execFileSync('git', ['ls-tree', '-r', '--name-only', pin.sourceCommit, '--', 'engine'],
    { cwd: sourceRoot, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean).sort();
  assert.deepEqual(publishedInputs, inputs, 'Pinned engine inputs do not match the published source tree');
  for (const name of inputs) {
    const published = execFileSync('git', ['show', `${pin.sourceCommit}:${name}`], { cwd: sourceRoot, maxBuffer: 4*1024*1024 });
    assert.equal(hash(published), pin.engineInputs[name], `Pinned engine checksum differs from published source: ${name}`);
  }
  return { pin, baseline, pkg };
}

export async function buildFromPackage(root, baselineDirectory, tarball) {
  root = resolve(root);
  const { pin, baseline, pkg } = await verifyPublishedEngine(root, baselineDirectory, tarball);
  const dist = join(root, 'dist');
  await mkdir(dist, { recursive: true });
  assert((await lstat(dist)).isDirectory() && !(await lstat(dist)).isSymbolicLink(), 'dist must be a real directory');
  await files(root, 'dist'); // Refuse redirected output files before writing.
  const retained = {};
  for (const [name, value] of Object.entries(baseline.files)) {
    if (name.startsWith('assets/fonts/')) retained[name] = value;
    else if (name === 'dist/engine.wasm' || name === 'dist/THIRD_PARTY_NOTICES.txt' || name.startsWith('dist/preview-font-notices/')) {
      const destination = join(root, name);
      assert(!relative(dist, destination).startsWith('..'));
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(join(baselineDirectory, name), destination);
      retained[name] = value;
    }
  }
  await writeFile(join(dist, 'index.d.cts'), (await readFile(join(root, 'src/index.d.ts'), 'utf8')).replaceAll('./batch.js', './batch.cjs'));
  await copyFile(join(root, 'src/batch.d.ts'), join(dist, 'batch.d.cts'));
  await copyFile(join(root, 'src/ui.d.ts'), join(dist, 'ui.d.cts'));
  await copyFile(join(root, 'src/react-server.d.ts'), join(dist, 'react-server.d.cts'));
  await writeFile(join(dist, 'jsx-runtime.d.cts'), (await readFile(join(root, 'src/jsx-runtime.d.ts'), 'utf8')).replaceAll('./ui.js', './ui.cjs'));
  const manifest = { ...baseline, packageVersion: pkg.version, adapterVersion: pin.adapterVersion,
    engineProvenance: engineProvenance(pin), files: retained };
  Object.assign(manifest.files, await buildBrowser(root, manifest));
  Object.assign(manifest.files, await buildCloudflare(root, manifest));
  Object.assign(manifest.files, await buildMarkdown(root));
  Object.assign(manifest.files, await buildAngular(root));
  Object.assign(manifest.files, await buildTailwind(root));
  Object.assign(manifest.files, await buildFileParser(root));
  await writeFile(join(dist, 'build.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { ok: true, packageVersion: pkg.version, engineVersion: pin.engineVersion,
    wasmSha256: pin.wasmSha256, reusedFromPackage: pin.packageVersion, nativeBuildsRun: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { 'baseline-dir': { type: 'string' }, tarball: { type: 'string' } } });
  assert(values['baseline-dir'] && values.tarball, 'Supply --baseline-dir and --tarball for the pinned public package');
  const root = fileURLToPath(new URL('../', import.meta.url));
  console.log(JSON.stringify(await buildFromPackage(root, values['baseline-dir'], values.tarball)));
}

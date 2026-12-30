// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storeZip } from '../markdown/zip-store.js';

const root = dirname(fileURLToPath(import.meta.url));
const site = resolve(root, '../markdown/output/site');
const dest = join(site, 'docx');
const load = name => readFile(join(root, name));
const text = async name => (await load(name)).toString('utf8');
const put = async (name, data) => {
  const path = join(dest, name);
  await mkdir(dirname(path), { recursive: true });
  if (await realpath(dirname(path)) !== dirname(path)) throw new Error('Unexpected output path');
  await writeFile(path, data, { flag: 'wx' });
};
const runtime = 'node_modules/fullbleed/';
const info = JSON.parse(await text(runtime + 'dist/browser/asset-manifest.json'));
const pkg = JSON.parse(await text('package.json'));
if (info.packageVersion !== pkg.dependencies.fullbleed || info.engineVersion !== '2.5.51') {
  throw new Error('Check the installed example dependencies.');
}
await mkdir(site, { recursive: true });
if (await realpath(site) !== site || dirname(dest) !== site) throw new Error('Unexpected site directory');
await mkdir(dest, { recursive: true });
if (await realpath(dest) !== dest) throw new Error('Unexpected output directory');
await rm(dest, { force: true, recursive: true });
for (const [name, entry] of Object.entries(info.files)) {
  if (!/^[a-z0-9._/-]+$/i.test(name) || name.includes('..') || name.startsWith('/')) throw new Error('Unexpected asset path');
  const data = await load(runtime + entry.source);
  if (data.length !== entry.bytes || createHash('sha256').update(data).digest('hex') !== entry.sha256) {
    throw new Error('Browser asset mismatch for ' + name);
  }
  await put('runtime/' + name, data);
}
const sample = 'alder-island.docx';
for (const name of ['index.html', 'editor.css', 'app.js', 'layout.mjs', 'mark.svg', sample]) await put(name, await load(name));
await put('zip-store.js', await load('../markdown/zip-store.js'));
await put('licenses.txt', [
  'Fullbleed · See runtime/THIRD_PARTY_NOTICES.txt for additional notices.',
  await text('../../LICENSE'), 'saxes 6.0.0', await text('SAXES-LICENSE.txt'),
  'xmlchars 2.2.0', await text('node_modules/xmlchars/LICENSE'),
].join('\n'));
await build({ entryPoints: [join(root, 'reader.js')], bundle: true, format: 'esm', platform: 'browser',
  outfile: join(dest, 'reader.js'), target: 'es2022', minify: true });
const sources = {};
for (const name of ['package.json', 'package-lock.json', 'archive.mjs', 'xml.mjs', 'pictures.mjs',
  'docx.mjs', 'layout.mjs', 'settings.json', 'render.mjs']) sources[name] = await text(name);
sources['README.md'] = await text('START.md');
sources.LICENSE = await text('../../LICENSE');
await put('sources.js', 'export const sources = ' + JSON.stringify(sources) + ';\n');
const files = Object.entries(sources).map(([name, value]) => ({ name, bytes: Buffer.from(value) }));
files.push({ name: sample, bytes: await load(sample) });
await put('fullbleed-docx.zip', storeZip(files));
execFileSync(process.execPath, ['render.mjs', sample, join(dest, 'alder-island.pdf')], { cwd: root, stdio: 'inherit' });

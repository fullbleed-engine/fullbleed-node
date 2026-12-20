// SPDX-License-Identifier: MIT
// Called by prepare.py after checking the published engine and notices.
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const staging = resolve(process.argv[2]);
const assets = JSON.parse(await readFile(join(staging, 'assets.json'), 'utf8'));
const define = {
  __BUTTON_HOSTED__: 'false',
  __FULLBLEED_PACKAGE_VERSION__: JSON.stringify(assets.packageVersion),
  __FULLBLEED_ENGINE_VERSION__: JSON.stringify(assets.engineVersion),
  __FULLBLEED_RUNTIME_FILES__: JSON.stringify(assets.files),
  __FULLBLEED_FONT_NAMES__: JSON.stringify(assets.fonts),
  __BUTTON_VERSION__: JSON.stringify(assets.buttonVersion),
};
async function bundle(file, marker, payload) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['examples/button/' + file], write: false,
    bundle: true, format: 'iife', target: 'es2022', platform: 'browser', minify: true,
    charset: 'ascii', legalComments: 'inline', define, metafile: true,
  });
  assert(Object.values(result.metafile.outputs).every(item => item.imports.length === 0));
  // Keep megabytes of binary literals out of the bundler's syntax tree.
  const source = result.outputFiles[0].text;
  assert.equal(source.split(marker).length, 2);
  return source.replace(marker, () => JSON.stringify(payload));
}
const files = {};
for (const [name, record] of Object.entries(assets.files)) {
  const data = await readFile(join(staging, name));
  assert.equal(data.length, record.bytes);
  assert.equal(createHash('sha256').update(data).digest('hex'), record.sha256);
  files[name] = data.toString('base64');
}
const worker = await bundle('worker.js', '__BUTTON_FILES__', files);
const script = await bundle('button.js', '__BUTTON_WORKER__', worker);
const notices = await readFile(join(staging, 'NOTICES.txt'), 'utf8');
const header = `/*! Fullbleed PDF button ${assets.buttonVersion} | Fullbleed ${assets.engineVersion}\n${notices.replaceAll('*/', '* /')}\n*/\n`;
await writeFile(join(staging, 'fullbleed.js'), header + script, { flag: 'wx' });

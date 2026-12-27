#!/usr/bin/env node
// SPDX-License-Identifier: MIT
'use strict';
const { writeFile, mkdir } = require('node:fs/promises');
const { resolve, join, dirname, relative, isAbsolute } = require('node:path');
const { readBrowserAssets } = require('./browser-assets.cjs');

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log('Usage: fullbleed-browser-assets OUTPUT_DIRECTORY\nCopies the browser client, worker, engine, fonts and license notices. Existing runtime files in the named directory are replaced.');
    return;
  }
  if (args.length !== 1 || args[0].startsWith('-') || !args[0].trim()) throw new Error('Pass one output directory, for example: fullbleed-browser-assets public/fullbleed');
  const root = resolve(__dirname, '..');
  const destination = resolve(args[0]);
  const inside = relative(root, destination);
  if (!inside || (!inside.startsWith('..') && !isAbsolute(inside))) throw new Error('Choose an output directory outside the installed Fullbleed package.');
  const { files, packageVersion, engineVersion, bytes } = await readBrowserAssets();
  for (const file of files) {
    const path = join(destination, file.name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file.data);
  }
  console.log(JSON.stringify({ ok: true, directory: destination, packageVersion,
    engineVersion, files: files.length, bytes }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

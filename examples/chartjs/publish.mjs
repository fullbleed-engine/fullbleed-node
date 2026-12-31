// SPDX-License-Identifier: MIT
// Publish a hosted build and a separate, runnable copy of the original example.
import { cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { storeZip } from '../markdown/zip-store.js';

const site = resolve('../markdown/output/site');
const target = join(site, 'chartjs');
await mkdir(site, { recursive: true });
if (await realpath(site) !== site || await realpath('dist') !== resolve('dist')) {
  throw new Error('Unexpected site or build directory');
}
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const entry = lock.packages['node_modules/fullbleed'];
if (entry.version !== pkg.dependencies.fullbleed ||
    entry.resolved !== 'https://registry.npmjs.org/fullbleed/-/fullbleed-' + entry.version + '.tgz') {
  throw new Error('Expected the published Fullbleed package');
}
const files = [
  'README.md', 'LICENSE', '.gitignore', 'index.html', 'app.js', 'model.mjs', 'model.test.mjs',
  'mark.svg', 'report.css', 'screen.css', 'notices.mjs', 'package.json', 'package-lock.json',
];
const entries = await Promise.all(files.map(async name => ({ name, bytes: await readFile(name) })));
await cp('dist', target, { recursive: true, force: false, errorOnExist: true });
await writeFile(join(target, 'chartjs-starter.zip'), storeZip(entries), { flag: 'wx' });

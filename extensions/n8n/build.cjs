// SPDX-License-Identifier: MIT
'use strict';
const { cpSync, mkdirSync, copyFileSync, existsSync, lstatSync } = require('node:fs');
const { join, resolve } = require('node:path');
const assert = require('node:assert/strict');

const dest = resolve(__dirname, 'dist/fullbleed');
if (existsSync(dest)) throw Error('Use a fresh build directory. dist/fullbleed already exists.');
const lock = require('./package-lock.json').packages;
const packages = ['node_modules/fullbleed', 'node_modules/@bjorn3/browser_wasi_shim'];
assert.deepEqual(Object.keys(lock).sort(), ['', ...packages].sort());
mkdirSync(dest, { recursive: true });
for (const name of packages) {
  const source = join(__dirname, name);
  assert.equal(require(join(source, 'package.json')).version, lock[name].version);
  cpSync(source, join(dest, name), {
    recursive: true, force: false, errorOnExist: true,
    filter(path) {
      assert.ok(!lstatSync(path).isSymbolicLink());
      return !path.split(/[\\/]/).pop().startsWith('.');
    },
  });
}
mkdirSync(join(dest, 'icons'));
for (const file of ['FullbleedPdf.node.js', 'invoice.cjs', 'icons/fullbleed.svg', 'LICENSE']) {
  copyFileSync(join(__dirname, file), join(dest, file));
}
const { description } = new (require(join(dest, 'FullbleedPdf.node.js')).FullbleedPdf)();
assert.equal(description.name, 'fullbleedPdf');
// n8n's icon route requires a directory between the package name and the SVG.
assert.match(description.icon, /^file:icons\/[a-zA-Z0-9_-]+\.svg$/);
assert.ok(lstatSync(join(dest, description.icon.slice('file:'.length))).isFile());
console.log('Built dist/fullbleed with Fullbleed', lock['node_modules/fullbleed'].version);

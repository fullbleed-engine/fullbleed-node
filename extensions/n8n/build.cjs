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
for (const file of ['FullbleedPdf.node.js', 'invoice.cjs', 'fullbleed.svg', 'LICENSE']) {
  copyFileSync(join(__dirname, file), join(dest, file));
}
assert.equal(new (require(join(dest, 'FullbleedPdf.node.js')).FullbleedPdf)().description.name, 'fullbleedPdf');
console.log('Built dist/fullbleed with Fullbleed', lock['node_modules/fullbleed'].version);

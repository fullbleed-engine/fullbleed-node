// SPDX-License-Identifier: MIT
'use strict';

const { readFile } = require('node:fs/promises');
const { resolve, join } = require('node:path');
const { createHash } = require('node:crypto');

// Both the copy command and Vite consume the same complete, verified bytes.
async function readBrowserAssets() {
  const root = resolve(__dirname, '..');
  const manifest = JSON.parse(await readFile(join(root, 'dist/browser/asset-manifest.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (manifest.schema !== 'fullbleed.browser-assets.v1' || manifest.packageVersion !== pkg.version || manifest.engineVersion !== pkg.fullbleed.engineVersion) throw new Error('The browser build does not match the installed package.');
  const files = [];
  for (const [name, record] of Object.entries(manifest.files)) {
    for (const path of [name, record.source]) {
      if (typeof path !== 'string' || /[\\:\0]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('The browser asset manifest contains an invalid path.');
    }
    const data = await readFile(join(root, record.source));
    if (data.length !== record.bytes || createHash('sha256').update(data).digest('hex') !== record.sha256) throw new Error('The installed browser asset failed verification: ' + name);
    files.push({ name, data, bytes: record.bytes, sha256: record.sha256 });
  }
  const summary = JSON.stringify({ schema: manifest.schema,
    packageVersion: pkg.version, engineVersion: manifest.engineVersion, engineFeatures: manifest.engineFeatures,
    files: Object.fromEntries(files.map(({ name, bytes, sha256 }) => [name, { bytes, sha256 }])) }, null, 2) + '\n';
  const bytes = files.reduce((sum, file) => sum + file.bytes, 0);
  files.push({ name: 'build.json', data: Buffer.from(summary) });
  return { files, bytes, packageVersion: pkg.version, engineVersion: manifest.engineVersion };
}

exports.readBrowserAssets = readBrowserAssets;

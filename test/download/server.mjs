// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as vite8 from 'vite';
import * as vite7 from 'vite7';
import webpack from 'webpack';
import { renderPdf, version } from 'fullbleed/download';

// Importing during server rendering must not touch the DOM or start a worker.
await assert.rejects(renderPdf({ html: '<p>test</p>' }), { code: 'UNSUPPORTED_BROWSER' });
const root = fileURLToPath(new URL('.', import.meta.url));
const endpoint = { host: '127.0.0.1', port: 0 };
const servers = [];
const urls = {};
const base = '/store/';
const out = join(root, '.output');
await mkdir(out, { recursive: true });
function remember(name, server) {
  servers.push(server);
  urls[name] = server.resolvedUrls.local[0];
}
async function preview(name, outDir) {
  remember(name, await vite8.preview({ root, base, logLevel: 'error', preview: endpoint, build: { outDir } }));
}
try {
  for (const [name, api] of [['vite7', vite7], ['vite8', vite8]]) {
    const cfg = { root, base, cacheDir: join(out, 'cache-' + name), logLevel: 'error' };
    // Build and serve use different NODE_ENV values in separate CLI invocations.
    process.env.NODE_ENV = 'development';
    const dev = await api.createServer({ ...cfg, server: endpoint, optimizeDeps: { force: true } });
    await dev.listen();
    remember(name + '-dev', dev);
    process.env.NODE_ENV = 'production';
    const outDir = join(out, name);
    await api.build({ ...cfg, build: { outDir } });
    await preview(name, outDir);
  }
  const dest = join(out, 'webpack');
  const compiler = webpack({
    context: root, mode: 'production', entry: './app.js', devtool: false,
    output: { filename: 'app.js', path: dest, clean: true },
  });
  try {
    await new Promise((resolve, reject) => compiler.run((err, stats) => {
      if (err || stats.hasErrors()) reject(err || new Error(stats.toString({ all: false, errors: true })));
      else resolve();
    }));
  } finally {
    await new Promise(resolve => compiler.close(resolve));
  }
  await writeFile(join(dest, 'index.html'), await readFile(join(root, 'index.html')));
  await preview('webpack', dest);
  await writeFile(process.argv[2] + '.tmp', JSON.stringify({
    version, tools: { vite7: vite7.version, vite8: vite8.version, webpack: webpack.version }, urls,
  }));
  await rename(process.argv[2] + '.tmp', process.argv[2]);
  process.stdin.resume();
  await new Promise(resolve => process.stdin.once('end', resolve));
} finally {
  await Promise.all(servers.map(s => s.close()));
}

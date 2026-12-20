// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { mkdir, copyFile, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

await mkdir('public', { recursive: true });
const resolve = createRequire(import.meta.url).resolve;
const licenses = await Promise.all(['react', 'react-dom', 'scheduler'].map(name =>
  readFile(join(dirname(resolve(name + '/package.json')), 'LICENSE'), 'utf8')));
const common = { bundle: true, target: 'es2022', jsx: 'automatic', loader: { '.css': 'text' } };
await build({ ...common, entryPoints: ['server.jsx'], outfile: 'server.mjs',
  platform: 'node', packages: 'external', format: 'esm' });
await build({ ...common, entryPoints: ['app.jsx'], outfile: 'public/app.js',
  platform: 'browser', format: 'esm', minify: true, legalComments: 'inline',
  banner: { js: '/*!\n' + [...new Set(licenses)].join('\n') + '\n*/' } });
for (const name of ['index.html', 'screen.css', 'ticket.css']) await copyFile(name, 'public/' + name);

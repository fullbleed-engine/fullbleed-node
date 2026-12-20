// SPDX-License-Identifier: MIT
import { build } from 'esbuild';
import { mkdir, copyFile, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

await mkdir('public/tailwind', { recursive: true });
const resolve = createRequire(import.meta.url).resolve;
const licenses = await Promise.all(['react', 'react-dom', 'scheduler'].map(name =>
  readFile(join(dirname(resolve(name + '/package.json')), 'LICENSE'), 'utf8')));
licenses.push(await readFile(join(dirname(resolve('fullbleed/tailwind')), 'TAILWIND_NOTICES.txt'), 'utf8'));
const common = { bundle: true, target: 'es2022', jsx: 'automatic', loader: { '.css': 'text' } };
await build({ ...common, entryPoints: ['server.jsx', 'make-certificate.jsx'], outdir: '.', outExtension: { '.js': '.mjs' },
  platform: 'node', packages: 'external', format: 'esm' });
await build({ ...common, entryPoints: { app: 'app.jsx', 'tailwind/certificate': 'tailwind.jsx' },
  outdir: 'public', splitting: true, chunkNames: 'chunks/[name]-[hash]',
  platform: 'browser', format: 'esm', minify: true, legalComments: 'inline',
  banner: { js: '/*!\n' + [...new Set(licenses)].join('\n') + '\n*/' } });
await copyFile('tailwind.html', 'public/tailwind/index.html');
await copyFile('tailwind.css', 'public/tailwind/screen.css');
for (const name of ['index.html', 'screen.css', 'ticket.css']) await copyFile(name, 'public/' + name);

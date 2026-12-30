// SPDX-License-Identifier: MIT
// Run in examples/tiptap after a hosted build. Only copy the original sample and known starter files.
import { execFileSync } from 'node:child_process'
import { cp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { storeZip } from '../markdown/zip-store.js'

const site = resolve('../markdown/output/site')
const target = join(site, 'tiptap')
await mkdir(site, { recursive: true })
if (await realpath(site) !== site || await realpath('dist') !== resolve('dist')) {
  throw new Error('Unexpected site or build directory')
}
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const dependency = lock.packages['node_modules/fullbleed']
if (dependency.version !== pkg.dependencies.fullbleed ||
    dependency.resolved !== 'https://registry.npmjs.org/fullbleed/-/fullbleed-' + dependency.version + '.tgz') {
  throw new Error('Expected the published npm package')
}
await cp('dist', target, { recursive: true, force: false, errorOnExist: true })
const files = [
  'README.md', 'LICENSE', '.gitignore', 'index.html', 'main.jsx', 'editor.mjs', 'style.css',
  'draft.mjs', 'draft.test.mjs',
  'print.mjs', 'garden.json', 'public/garden.png', 'public/mark.svg',
  'package.json', 'package-lock.json', 'licenses.mjs',
]
const entries = await Promise.all(files.map(async name => ({ name, bytes: await readFile(name) })))
await writeFile(join(target, 'tiptap-starter.zip'), storeZip(entries), { flag: 'wx' })
execFileSync(process.execPath, ['print.mjs', 'garden.json', join(target, 'garden')], { stdio: 'inherit' })

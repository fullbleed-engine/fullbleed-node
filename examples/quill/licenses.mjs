// SPDX-License-Identifier: MIT
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const notices = [await readFile('LICENSE', 'utf8')]
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || pkg.dev) continue
  if (!/^node_modules\/[a-z0-9_@./-]+$/i.test(path) || path.includes('..')) throw new Error('Unexpected dependency path.')
  const files = (await readdir(path)).filter(file => /^(licen[sc]e|copying|notice)\b/i.test(file))
  if (!files.length) throw new Error('Missing license in ' + path)
  for (const file of files.sort()) {
    notices.push(path + ' ' + pkg.version + '\n\n' + await readFile(path + '/' + file, 'utf8'))
  }
}
await mkdir('public', { recursive: true })
await writeFile('public/licenses.txt', notices.join('\n\n'))

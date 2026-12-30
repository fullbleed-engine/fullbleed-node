// Keep garden.png in public/ or next to this file.
// npm install fullbleed@0.24.0
// node print.mjs [path-to-editor.json] [output-name]
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { renderPdf } from 'fullbleed'
import { prepareTiptap } from 'fullbleed/tiptap'

const [input = 'garden.json', name = 'notes'] = process.argv.slice(2)
const draft = JSON.parse(await readFile(input, 'utf8'))
const cover = existsSync('public/garden.png') ? 'public/garden.png' : 'garden.png'
const prepared = prepareTiptap(draft, {
  images: { 'garden.png': await readFile(cover) },
  theme: 'field',
  paper: 'A4',
})
const { pdf, pages, previews } = await renderPdf({ ...prepared, previewDpi: 120 })
const files = [
  [name + '.pdf', pdf],
  ...previews.map((bytes, i) => [name + '-' + (i + 1) + '.png', bytes]),
]
for (const [path] of files) {
  if (existsSync(path)) throw new Error(path + ' exists. Choose a different output name.')
}
for (const [path, bytes] of files) await writeFile(path, bytes, { flag: 'wx' })
console.log(`Wrote ${name}.pdf (${pages} pages) and ${previews.length} page previews.`)

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { getSchema } from '@tiptap/core'
import { readDraft } from './draft.mjs'
import { extensions } from './editor.mjs'

const schema = getSchema(extensions)
const layout = { images: { 'garden.png': await readFile('public/garden.png') } }
const parse = value => readDraft(new File([JSON.stringify(value)], 'draft.json'), schema, layout)
const doc = (...content) => ({ type: 'doc', content })
const paragraph = { type: 'paragraph' }
const row = attrs => ({ type: 'tableRow', content: [{ type: 'tableCell', attrs, content: [paragraph] }] })
const link = attrs => doc({ type: 'paragraph', content: [{ type: 'text', text: 'Go', marks: [{ type: 'link', attrs }] }] })

test('reopen the field notes, a blank page and ordinary editor JSON', async () => {
  const garden = JSON.parse(await readFile('garden.json', 'utf8'))
  for (const data of [garden, doc(paragraph), link({ href: 'https://example.org/' }),
    doc({ type: 'table', content: [row({ colspan: 2, colwidth: [70, 120] })] })]) {
    const saved = schema.nodeFromJSON(data).toJSON()
    assert.deepEqual(await parse(data), saved)
    assert.deepEqual(await parse(saved), saved)
  }
})

test('reject broken, oversized or deeply nested files', async () => {
  for (const file of ['<p>hello</p>', Uint8Array.of(255)]) {
    await assert.rejects(readDraft(new File([file], 'doc.json'), schema, layout), /valid UTF-8 JSON/)
  }
  await assert.rejects(readDraft({ size: 1024 * 1024 + 1 }, schema, layout), /1 MiB/)
  let block = paragraph
  for (let n = 0; n < 33; n++) block = { type: 'blockquote', content: [block] }
  await assert.rejects(parse(doc(block)), /nesting/)
  await assert.rejects(parse(doc(...Array(5000).fill(paragraph))), /5,000/)
})

test('reject unsupported content before the editor drops or changes it', async () => {
  for (const data of [{}, doc({ type: 'mention' }), doc({ type: 'constructor' }),
    doc({ type: 'bulletList', content: [] }), doc({ type: 'heading', attrs: { level: 9 } }),
    doc({ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'custom' }] }] }),
    doc({ type: 'paragraph', attrs: { style: 'display:none' } }),
    doc({ type: 'table', content: [row({ colspan: 2 }), row({})] }),
    doc({ type: 'table', content: [row({ colspan: 1, colwidth: [5, 6] })] }),
    doc({ type: 'table', content: [row({ colspan: 65 })] }),
    doc({ type: 'table', content: [row({ rowspan: 99 })] })]) {
    await assert.rejects(parse(data))
  }
})

test('only load bundled pictures, typed attributes and printable links', async () => {
  for (const src of ['https://example.org/pic.png', './garden.png', 'data:image/png,', '__proto__']) {
    await assert.rejects(parse(doc({ type: 'image', attrs: { src } })), /sample image/)
  }
  for (const data of [link({ href: 'javascript:alert(1)' }), link({ href: 'https://example.org/', class: 'hidden' }),
    doc({ type: 'image', attrs: { src: 'garden.png', title: ['span', 'x'] } }),
    doc({ type: 'image', attrs: { src: 'garden.png', width: -1 } }),
    doc({ type: 'image', attrs: { src: 'garden.png', onerror: 'x' } })]) {
    await assert.rejects(parse(data))
  }
})

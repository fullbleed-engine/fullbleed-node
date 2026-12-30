// SPDX-License-Identifier: MIT
import { TableMap } from '@tiptap/pm/tables'
import { prepareTiptap } from 'fullbleed/tiptap'

const limit = 1024 * 1024
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const size = v => Number.isInteger(v) && v > 0 && v <= 4096

// ProseMirror fills defaults and can silently drop extra fields. Inspect the raw
// file first, including attributes that the print formatter doesn't need.
function checkShape(doc, schema) {
  let count = 0
  function visit(node, depth, mark = false) {
    if (++count > 5000 || depth > 32) throw new Error('Use up to 5,000 nodes and marks and 32 levels of nesting.')
    const types = mark ? schema.marks : schema.nodes
    if (!record(node) || typeof node.type !== 'string' || !Object.hasOwn(types, node.type)) {
      throw new Error('This editor does not support a node or mark in this draft. Check the starter’s extensions.')
    }
    const keys = mark ? ['type', 'attrs'] : ['type', 'attrs', 'content', 'marks', 'text']
    if (Object.keys(node).some(key => !keys.includes(key))) throw new Error('Unexpected field in Tiptap JSON.')
    const attrs = node.attrs === undefined ? {} : node.attrs
    if (!record(attrs)) throw new Error('Expected an object for attributes.')
    const type = types[node.type]
    for (const [key, value] of Object.entries(attrs)) {
      if (!Object.hasOwn(type.attrs, key)) throw new Error(`Unsupported attribute on ${node.type}.`)
      if (value === null && type.attrs[key].default === null) continue
      if (key === 'colwidth') {
        if (!Array.isArray(value) || value.length !== (attrs.colspan ?? 1) ||
            !value.every(n => n === 0 || size(n))) throw new Error('Invalid table column widths.')
      } else if (key === 'width' || key === 'height') {
        if (!size(value)) throw new Error('Invalid image dimensions.')
      } else if (['level', 'start', 'colspan', 'rowspan'].includes(key)) {
        if (!Number.isSafeInteger(value) || value < 1) throw new Error('Expected an integer attribute.')
      } else if (typeof value !== (key === 'checked' ? 'boolean' : 'string')) {
        throw new Error(`Invalid ${key} on ${node.type}.`)
      }
    }
    if (node.type === 'table' && node.content?.length > 256) throw new Error('Use tables with at most 256 rows.')
    if (node.type === 'image' && attrs.src !== 'garden.png') {
      throw new Error('Only the sample image garden.png is available here. Remove other images or use the starter.')
    }
    if (node.type === 'link' && (attrs.class != null || ![null, undefined, '_blank', '_self'].includes(attrs.target) ||
        (attrs.rel != null && !/^(?:(?:noopener|noreferrer|nofollow)\s*)+$/.test(attrs.rel)))) {
      throw new Error('Unsupported link attributes.')
    }
    if (attrs.align != null && !['left', 'center', 'right', 'justify'].includes(attrs.align)) {
      throw new Error('Invalid table alignment.')
    }
    if (attrs.language != null && !/^[\w.+#-]{1,60}$/.test(attrs.language)) throw new Error('Invalid code language.')
    if (attrs.type != null && !['1', 'a', 'A', 'i', 'I'].includes(attrs.type)) throw new Error('Invalid list style.')
    if (node.content !== undefined) {
      if (!Array.isArray(node.content)) throw new Error('Expected an array of content.')
      for (const child of node.content) visit(child, depth + 1)
    }
    if (node.marks !== undefined) {
      if (!Array.isArray(node.marks)) throw new Error('Expected an array of marks.')
      for (const item of node.marks) visit(item, depth + 1, true)
    }
  }
  if (doc?.type !== 'doc') throw new Error('Choose a Tiptap document saved with Save JSON or editor.getJSON().')
  visit(doc, 0)
}

export async function readDraft(file, schema, layout) {
  if (file.size > limit) throw new Error('Choose a JSON file up to 1 MiB.')
  let doc
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
  } catch {
    throw new Error('Could not read this file. Choose valid UTF-8 JSON.')
  }
  checkShape(doc, schema)
  // Validate the print boundary too (including URL protocols and span limits).
  prepareTiptap(doc, layout)
  try {
    const parsed = schema.nodeFromJSON(doc)
    parsed.check()
    parsed.descendants(node => {
      if (node.type.name !== 'table') return
      // Bound the grid before TableMap allocates a slot for every cell.
      const widths = Array(node.childCount).fill(0)
      node.forEach((row, _, index) => row.forEach(cell => {
        const { rowspan, colspan } = cell.attrs
        if (index + rowspan > widths.length) throw new Error('Row span outside table.')
        for (let i = index; i < index + rowspan; i++) {
          widths[i] += colspan
          if (widths[i] > 64) throw new Error('Too many columns.')
        }
      }))
      const map = TableMap.get(node)
      if (!map.width || map.problems) throw new Error('Invalid table.')
    })
    return parsed.toJSON()
  } catch {
    throw new Error('This draft has invalid blocks, marks or table cells for the starter’s Tiptap schema.')
  }
}

import { Node } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Image from '@tiptap/extension-image'

const Break = Node.create({
  name: 'pageBreak', group: 'block', atom: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => ['div', { 'data-page-break': '', 'aria-label': 'Page break' }],
})

export const extensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  TableKit, Highlight, TaskList, TaskItem.configure({ nested: true }),
  TextAlign.configure({ types: ['paragraph', 'heading'] }), Image, Break,
]

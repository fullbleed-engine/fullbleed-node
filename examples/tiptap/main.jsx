// SPDX-License-Identifier: MIT
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { downloadTiptapPdf, prepareTiptap } from 'fullbleed/tiptap'
import { getNoticesUrl, renderPdf } from 'fullbleed/download'
import { extensions } from './editor.mjs'
import draft from './garden.json'
import './style.css'

const published = 'https://fullbleed-engine.github.io/fullbleed-node/tiptap/'
const starter = import.meta.env.MODE === 'hosted' ? './tiptap-starter.zip' : published + 'tiptap-starter.zip'
const notices = import.meta.env.DEV ? published + 'licenses.txt' : './licenses.txt'

const toolbar = [
  ['Bold', 'bold', 'B', chain => chain.toggleBold()],
  ['Italic', 'italic', 'I', chain => chain.toggleItalic()],
  ['Heading', 'heading', 'H₂', chain => chain.toggleHeading({ level: 2 })],
  ['Highlight', 'highlight', 'Mark', chain => chain.toggleHighlight()],
  ['Checklist', 'taskList', 'Tasks', chain => chain.toggleTaskList()],
  ['Quotation', 'blockquote', 'Quote', chain => chain.toggleBlockquote()],
]

function Formatting({ editor }) {
  const pressed = useEditorState({
    editor,
    selector: ({ editor }) => toolbar.map(([, type]) => editor.isActive(type, type === 'heading' ? { level: 2 } : {})),
  })
  return <div className="tools" role="group" aria-label="Formatting">
    {toolbar.map(([name, type, text, action], i) =>
      <button type="button" key={name} title={name} aria-label={name} aria-pressed={pressed[i]}
        className={type} onClick={() => action(editor.chain().focus()).run()}>{text}</button>
    )}
    <button type="button" title="Append a new page" onClick={() =>
      editor.chain().focus('end').insertContentAt(editor.state.doc.content.size, [
        { type: 'pageBreak' },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Field observations' }] },
        { type: 'paragraph' },
      ]).focus('end').run()}>+ Page</button>
    <button type="button" title="Undo" aria-label="Undo" className="undo" onClick={() => editor.chain().focus().undo().run()}><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 3-5 5 5 5M3 8h10a5 5 0 0 1 0 10H9" stroke="currentColor" strokeWidth="1.9" fill="none"/></svg></button>
  </div>
}

function saveDraft(editor) {
  const json = JSON.stringify(editor.getJSON(), null, 2) + '\n'
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'draft.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function PrintPreview({ editor, revision }) {
  const [theme, setTheme] = useState('field')
  const [paper, setPaper] = useState('A4')
  const [images, setImages] = useState(null)
  const [preview, setPreview] = useState(null)
  const [index, setIndex] = useState(0)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(null)
  const layout = useMemo(() => ({ theme, paper, images }), [theme, paper, images])

  useEffect(() => {
    const controller = new AbortController()
    fetch('./garden.png', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      setImages({ 'garden.png': new Uint8Array(await response.arrayBuffer()) })
    }).catch(() => {
      if (!controller.signal.aborted) setFailure('The cover could not load. Reload the page to retry.')
    })
    return () => controller.abort()
  }, [])

  // Cancel work when the content or print settings change. Release old image URLs on cleanup.
  useEffect(() => {
    if (!images) return
    const controller = new AbortController()
    const { signal } = controller
    active.current = signal
    setFailure('')
    const urls = []
    const timer = setTimeout(async () => {
      try {
        const input = prepareTiptap(editor, layout)
        const { previews } = await renderPdf({ ...input, previewDpi: 120, maxPages: 12, signal })
        if (signal.aborted) return
        for (const bytes of previews) {
          urls.push(URL.createObjectURL(new Blob([bytes], { type: 'image/png' })))
        }
        setPreview({ revision, layout, urls })
        setIndex(page => Math.min(page, urls.length - 1))
      } catch (error) {
        if (!signal.aborted) setFailure(error.message)
      }
    }, 280)
    return () => {
      clearTimeout(timer)
      controller.abort()
      urls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [editor, images, layout, revision])

  async function print() {
    const signal = active.current
    setFailure('')
    setBusy(true)
    try {
      await downloadTiptapPdf(editor, { ...layout, fileName: 'notes.pdf', maxPages: 12, signal })
    } catch (error) {
      if (!signal.aborted && error.code !== 'DOCUMENT_CHANGED') setFailure(error.message)
    } finally {
      setBusy(false)
    }
  }

  const ready = preview && preview.revision === revision && preview.layout === layout
  const pages = ready ? preview.urls.length : 0
  const page = Math.min(index, pages - 1)
  const status = pages ? `Page ${page + 1} of ${pages}` : 'Preparing preview…'
  return <section className="proof" id="preview" aria-label="PDF preview">
    <div className="settings">
      <label>Style<select aria-label="Style" value={theme} onChange={e => setTheme(e.target.value)}>
        <option value="field">Field</option><option value="studio">Studio</option><option value="ink">Ink</option>
      </select></label>
      <label>Paper<select aria-label="Paper" value={paper} onChange={e => setPaper(e.target.value)}>
        <option>A4</option><option>Letter</option>
      </select></label>
      <button type="button" className="primary" disabled={!ready || busy} onClick={print}>
        <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v10m-4-4 4 4 4-4M3 12v5h14v-5" stroke="currentColor" strokeWidth="1.8" fill="none"/></svg>
        {busy ? 'Preparing…' : 'Download PDF'}
      </button>
    </div>
    <div className="bed">
      <div className="pager">
        <span className="tag">Print preview</span>
        <button type="button" disabled={page <= 0} aria-label="Previous page" onClick={() => setIndex(page - 1)}>‹</button>
        <span aria-live="polite">{failure ? 'Check document' : status}</span>
        <button type="button" disabled={page + 1 >= pages} aria-label="Next page" onClick={() => setIndex(page + 1)}>›</button>
      </div>
      {failure && <p role="alert">{failure}</p>}
      <div className={'sheet ' + paper}>
        {pages > 0 && <img src={preview.urls[page]} alt={`Printed draft, page ${page + 1} of ${pages}`}/>}
      </div>
    </div>
  </section>
}

function App() {
  const [revision, setRevision] = useState(0)
  const editor = useEditor({
    extensions,
    content: draft,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': 'Tiptap draft', 'aria-multiline': 'true' },
      // Paste as plain text. Do not give clipboards or dropped files a way to request remote images.
      handleDOMEvents: {
        paste: (view, event) => {
          event.preventDefault()
          const text = event.clipboardData?.getData('text/plain')
          if (text) view.pasteText(text)
          return true
        },
        drop: (_view, event) => { event.preventDefault(); return true },
      },
    },
    onUpdate: () => setRevision(r => r + 1),
  })
  if (!editor) return null
  return <>
    <header><div className="wrap mast">
      <a className="brand" href="https://fullbleed.dev/"><img src="./mark.svg" alt="" width="29" height="29"/>Fullbleed</a>
      <nav aria-label="Resources">
        <a href="https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tiptap.md">API guide</a>
        <a className="project" href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/tiptap">GitHub ↗</a>
        <a className="starter" href={starter} download>React starter ↓</a>
      </nav>
    </div></header>
    <main className="wrap">
      <div className="headline">
        <div>
          <h1>Tiptap to PDF</h1>
          <p>Edit the field notes or check a task. Your PDF updates as you write.</p>
        </div>
        <div className="privacy">Edits stay in this tab</div>
        <a className="jump" href="#preview">Preview and download ↓</a>
      </div>
      <div className="workspace">
        <section className="draft" id="editor" aria-label="Document editor">
          <div className="bar">
            <span className="tag">Tiptap editor</span>
            <button type="button" onClick={() => {
              if (window.confirm('Replace your edits with the original field notes?')) editor.commands.setContent(draft)
            }}>Reset</button>
            <button type="button" className="save" onClick={() => saveDraft(editor)}>Save JSON</button>
          </div>
          <Formatting editor={editor}/>
          <EditorContent editor={editor}/>
        </section>
        <PrintPreview editor={editor} revision={revision}/>
      </div>
      <footer>
        <a className="jump" href="#editor">Back to editor ↑</a>
        <p>Paste plain text or edit the sample. Up to 12 pages. Save your JSON before closing.</p>
        <div><a href={getNoticesUrl()}>Engine notices</a> · <a href={notices}>Library licenses</a></div>
      </footer>
    </main>
  </>
}

createRoot(document.getElementById('app')).render(<App/>)

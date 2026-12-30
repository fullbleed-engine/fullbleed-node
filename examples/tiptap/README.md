# Tiptap to PDF with React and Node.js

[Edit the sample](https://fullbleed-engine.github.io/fullbleed-node/tiptap/) · [Download this starter](https://fullbleed-engine.github.io/fullbleed-node/tiptap/tiptap-starter.zip) · [PDF](https://fullbleed-engine.github.io/fullbleed-node/tiptap/garden.pdf) · [API guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tiptap.md)

Select **New** to start writing, **Open JSON** for a saved Tiptap draft, or **Sample** for the night garden. Check a task, add a page and select **Download PDF**. **Save JSON** keeps an editable copy on your device.

## Open a draft

Choose a UTF-8 JSON file containing the document returned by `editor.getJSON()`. The editor checks the file and tries printing it before replacing your work. If you’ve edited the current draft, choose **Cancel** to keep it. Each document has a separate undo history. **Style** and **Paper** stay selected in this tab and are separate from the JSON.

Files must fit the starter’s extensions, use at most 1 MiB, 5,000 nodes and marks, 32 levels of nesting and 12 printed pages. Tables allow up to 256 rows and 64 columns per row. The only bundled image is `garden.png`. For other pictures, map their exact names to bytes in your own app. See [the supported content](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tiptap.md).

## Run locally

Use a current Node.js 22 or 24 release with npm. From the project directory, run

```sh
npm ci --ignore-scripts
npm run dev
```

Open the localhost link. Run `npm test` to check the draft importer. For a production build, run `npm run build` and `npm run preview`. Serve the whole `dist` folder over HTTP or HTTPS so the worker can fetch the engine, bundled fonts and notices.

## Reprint your edits

Save the editor's `draft.json` in the project directory. For the same print settings, use **Field** and **A4**. Compare the browser PDF with `revised.pdf`.

```sh
npm run print
node print.mjs draft.json revised
```

The first command prints `garden.json` to `notes.pdf`. The second prints your saved edits. Each writes a PNG for every page. Use a fresh output name each time. JSON stores the document, including image names. Choose theme and paper separately in `print.mjs` and supply the referenced pictures as PNG or JPEG bytes.

## Use an existing editor

Install `fullbleed@0.24.0` alongside Tiptap. Call the helper from a button, passing a live editor. Here the draft has no images.

```js
import { downloadTiptapPdf } from 'fullbleed/tiptap'

export async function exportNotes(editor) {
  await downloadTiptapPdf(editor, { fileName: 'notes.pdf' })
}
```

Catch `DOCUMENT_CHANGED` if the user keeps typing during export. The stale PDF is discarded. See `main.jsx` for a live preview, local image bytes and cancellation. For a server or build script, `print.mjs` only needs Fullbleed and the saved input files.

## Scope

- The example uses React, Vite and Tiptap 3. See `editor.mjs` for the extension list and the example's `pageBreak` node.
- The browser example pastes plain text, keeps edits in memory and limits previews and downloads to 12 pages. Save the JSON before closing the tab. The starter download always contains the original fictional field notes.
- Print styles control page layout. Font sizes, table widths and line breaks can differ from the editor. Link labels print as text. Unsupported nodes and marks produce an error with the location in the draft.
- `garden.png` is an original illustration included with this MIT-licensed example. Library licenses and engine notices are linked in the running example.

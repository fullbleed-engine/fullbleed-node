# Print Quill documents in the browser and Node.js

Use the editor instance in a browser or save the result of `quill.getContents()`
to print it later. Both paths use the same layout. The server needs the
Fullbleed package and the saved data. Quill and a DOM are optional there.

```sh
npm install fullbleed
```

## Try one edit in both places

[Open the workshop sheet](https://fullbleed-engine.github.io/fullbleed-node/quill/). Change **Paper planets**
to **Lunar studio**, choose **Download PDF**, then **Save JSON**. Unzip
the [starter](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.26.0/quill-starter.zip),
copy `draft.json` into its folder and use Node.js 22.12 or later.

```sh
npm ci --ignore-scripts
node print.mjs draft.json
```

Compare `output/handout.pdf` with the browser download. The two paths
share `layout.js`. Use `npm run dev` to run the editor locally.

## Download from an editor

Add a button outside the editor and include an element for status messages.

```html
<button type="button" id="print">Download PDF</button>
<p role="status" id="status"></p>
```

Call this function with your existing Quill instance in a Vite or webpack app.

```js
import { downloadQuillPdf } from 'fullbleed/quill';

export function connectPrintButton(quill) {
  const button = document.querySelector('#print');
  const status = document.querySelector('#status');
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Preparing the PDF…';
    try {
      await downloadQuillPdf(quill, {
        fileName: 'workshop.pdf', theme: 'studio', paper: 'Letter', maxPages: 12,
      });
      status.textContent = 'Download started.';
    } catch (error) {
      status.textContent = error.code === 'DOCUMENT_CHANGED'
        ? 'The draft changed. Print the new version.'
        : error.message;
    } finally {
      button.disabled = false;
    }
  });
}
```

The download helper loads the browser renderer on demand. It takes a second
snapshot after printing so edits to text or images cannot download an old
version. Pass an `AbortSignal` as `signal` to cancel when the view closes.
[Browser deployment and worker settings](download.md) also apply.

## Print a saved Delta in Node.js

Save this example as `print.mjs` and run `node print.mjs` with Node.js 22
or later. Replace `draft` with `JSON.parse(await readFile('draft.json', 'utf8'))`
to print a saved document. Import `readFile` from `node:fs/promises` alongside
`writeFile`.

```js
import { writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { prepareQuill } from 'fullbleed/quill';

const draft = { ops: [
  { insert: 'Paper planets' },
  { insert: '\n', attributes: { header: 1 } },
  { insert: 'Session ', attributes: { bold: true } },
  { insert: '04' },
  { insert: '\n', attributes: { align: 'right' } },
  { insert: 'Bring coloured paper and scissors.\n' },
] };
const job = prepareQuill(draft, { theme: 'studio', paper: 'Letter' });
const { pdf } = await renderPdf(job);
await writeFile('workshop.pdf', pdf);
```

Quill puts [line formatting on the newline](https://quilljs.com/docs/delta/#line-formatting).
In this example the whole line **Session 04** aligns right. Only the first
word is bold. The following paragraph starts on the left.

Use `prepareQuill(quill)`, `prepareQuill(delta)` or `prepareQuill(delta.ops)`.
The result includes `html`, `css`, `assets` and `defaultStyles: false` for
`renderPdf`. CommonJS can use `require('fullbleed/quill')`. Use a full document
ending in a newline. A `text-change` event can describe only an edit. Save
`quill.getContents()` instead of the event's change operations.

## Formatting and images

| Option | How to use it |
| --- | --- |
| `paper` | `A4` by default, or `Letter` |
| `theme` | `field`, `studio` or `ink` |
| `css` | Append trusted print CSS. For example, `.fb-quill h2 { break-before: page }` starts each section on a new page. |
| `images` | Map exact `insert.image` strings to PNG or JPEG bytes, for example `{ 'logo.png': new Uint8Array(bytes) }`. An image source is never fetched or opened as a path. |

- Text can use bold, italic, underline, strike, code, subscript, superscript,
  serif or monospace, hex or RGB foreground and background colours, and
  absolute HTTP(S), email or telephone links. Treat links as styled text in
  print. The exporter does not promise clickable PDF annotations.
- Choose small, large or huge text. Custom positive integer sizes up to
  512 are interpreted as pixels. Explicit `px` and `pt` units are supported.
- Print headings 1–6, quotes, plain code lines, numbered and bullet lists,
  checklists and up to eight indent levels. Nested numbered lists use
  decimal labels. Line alignment accepts left, centre (`center`), right and
  justify. Justification of mixed styles is limited by the engine.
- Quill's base64 PNG and JPEG images work directly. Image dimensions are
  positive integer pixels up to 9,999. Use at most 128 distinct images and
  8 MiB of image bytes. Limit uploads and decoded image dimensions in your
  application before printing.
- Documents can contain up to 10,000 operations, 10,000 lines and two million
  UTF-16 code units of text. Validate data and permissions before accepting
  user content. Supply CSS and image bytes only from sources you control.

Unsupported formats such as direction changes, custom blots, video,
formulas and tables raise errors. The adapter prints document content
with a print theme. It does not copy toolbar controls, editor CSS or
syntax highlighting. Check the PDF with the fonts and languages you use.

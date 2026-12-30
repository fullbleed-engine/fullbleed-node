# Export Tiptap content to PDF

Use an existing editor in a browser or print its saved JSON from Node.js.
Fullbleed lays out the blocks at paper width. The editor toolbar, selection,
placeholder text and screen CSS stay out of the PDF.

Install `fullbleed` alongside your app. Reading saved JSON only requires
Fullbleed. The package has no runtime dependency on Tiptap.

```sh
npm install fullbleed
```

[Open a saved draft](https://fullbleed-engine.github.io/fullbleed-node/tiptap/) in the React starter.
Select **Open JSON** for a file from `editor.getJSON()`, or **New** for a blank page.
The [starter](../examples/tiptap/) checks its extension list, bundled picture and
12-page limit before replacing your draft. Save your changes with **Save JSON**.

## Download from the editor

This example uses a browser bundle built with Vite 7 or 8 or webpack 5.
Call it from a button outside the editable area. Pass the Tiptap editor
instance from your app, for example the value returned by React's `useEditor`.

```jsx
import { useState } from 'react';
import { downloadTiptapPdf } from 'fullbleed/tiptap';

export function ExportButton({ editor }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save() {
    setBusy(true);
    setMessage('Preparing PDF…');
    try {
      await downloadTiptapPdf(editor, {
        fileName: 'field-notes.pdf',
        paper: 'Letter',
        theme: 'studio',
      });
      setMessage('Download requested.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={!editor || busy} onClick={save}>Download PDF</button>
    <span role="status">{message}</span>
  </>;
}
```

The button reads `editor.getJSON()`. Rendering runs in a web worker. A second
read checks the print input before starting the download. If the printable
content changes, the request fails with `DOCUMENT_CHANGED`. The user can
print the new draft when ready. Closing the editor also stops the download.

Use the same [asset hosting requirements](download.md) as `fullbleed/download`.
The web build loads the worker's engine and fonts. Fullbleed does not send the
editor content to a conversion service. Your app controls any editor sync.

## Generate a PDF from stored JSON

Save the result of `editor.getJSON()` as `draft.json`. A small standalone input
looks like this.

```json
{
  "type": "doc",
  "content": [
    { "type": "heading", "attrs": { "level": 1 },
      "content": [{ "type": "text", "text": "Field notes" }] },
    { "type": "paragraph", "content": [
      { "type": "text", "text": "Meet at the west gate at " },
      { "type": "text", "text": "18:30", "marks": [{ "type": "bold" }] }
    ] }
  ]
}
```

Save `print.mjs` next to it, then run `node print.mjs` with Node.js 22 or newer.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { prepareTiptap } from 'fullbleed/tiptap';
import { renderPdf } from 'fullbleed';

const draft = JSON.parse(await readFile('draft.json', 'utf8'));
const input = prepareTiptap(draft, {
  paper: 'Letter',
  theme: 'studio',
  css: 'h1 { color: #253e85 } blockquote { break-inside: avoid }',
});
const { pdf } = await renderPdf({ ...input, maxPages: 60 });
await writeFile('field-notes.pdf', pdf, { flag: 'wx' });
```

For a browser preview, import `renderPdf` from `fullbleed/download`. Pass the
prepared object and `previewDpi: 96` in the same options object. The result
contains a `Uint8Array` of PDF bytes and one PNG byte array per page in
`previews`. Keep that result with the snapshot it represents.

## Choose what prints

`prepareTiptap(editorOrJson, options)` returns a synchronous print input.
`downloadTiptapPdf(editorOrJson, options)` accepts the same layout options
plus `fileName`, `fonts`, `previewDpi`, `timeoutMs`, `maxPages`, `allowMissingGlyphs`
and `signal`. It resolves with the browser render result.

| Option | Meaning |
| --- | --- |
| `paper` | `A4` (default) or `Letter` |
| `theme` | `field` (green), `studio` (navy and orange) or `ink` (grayscale) |
| `css` | Trusted print rules appended after the theme |
| `images` | A map from each exact image `src` to local PNG or JPEG bytes |

To print an image whose `src` is `cover.png`, pass
`{ images: { 'cover.png': new Uint8Array(bytes) } }`. The keys are identifiers.
The formatter never reads a file or requests a URL from the draft. An image
without corresponding bytes stops the export. Use trusted image data, keep
bytes unchanged during rendering and supply an appropriate font for the
languages in your draft.

## Check the editor schema

The formatter handles the following JSON structures.

- Paragraphs, heading levels 1–6, hard breaks, block quotes, rules, code
  blocks, bullet and ordered lists, nested items and checked or open tasks.
- Bold, italic, underline, strike, inline code, subscript, superscript,
  highlight, text and background colors, links and paragraph alignment.
  Colors use three or six hex digits or an integer `rgb()` triple.
- Tables with header cells, row and column spans and block content.
  An all-header first row without vertical spans becomes a table heading.
- Image nodes and explicit `pageBreak` blocks. A break starts a new page.
  The editor needs a corresponding extension to insert this kind of node.

The output uses the selected print theme. Editor-specific attributes such as
resized column widths, custom fonts, list marker styles, code language and node
view styling are ignored. HTTP, HTTPS and mailto links print their labels.
This engine version does not create clickable PDF annotations. Put important
destinations in the visible text.

Unknown nodes or marks raise a `TypeError` with a path into the JSON.
For a custom mention, for example, replace the mention with an ordinary
text node containing its label in a copy of the draft before printing.
Pass your application's validated document tree. The formatter checks
supported content and escapes text. It does not run your editor extensions
or validate a custom ProseMirror schema.

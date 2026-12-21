# Put HTML in an existing PDF with pdf-lib

[Try the editor](https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/) ·
[Before](https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/original.pdf) ·
[After](https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/field-guide.pdf) ·
[Download the project](https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/pdf-lib-project.zip)

Use an HTML string from a rich-text editor to fill a space on a page or add a
section to the end of a document. The demo uses a fictional walking guide.
Toggle **Show original** to see the space reserved for the trail notes.

## Try it in Node.js

Start with Node.js 22.13 or newer. In the extracted project run

```sh
npm ci --ignore-scripts
npm test
npm run sample
```

Open `result.pdf`. The sample refuses to overwrite it. Move it before running the
next command, which appends your own HTML as new pages.

```sh
npm run sample -- report.pdf notes.html
```

## Use the helper in an existing app

Copy [insert.mjs](./insert.mjs) next to your script. It takes a pdf-lib page or
document and a render function. The only dependencies for this path are
`fullbleed@0.16.0` and `pdf-lib@1.17.1`.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { renderPdf } from 'fullbleed';
import { drawHtml, appendHtml } from './insert.mjs';

const doc = await PDFDocument.load(await readFile('report.pdf'), { updateMetadata: false });
await drawHtml(doc.getPage(0), renderPdf, {
  html: '<p>Inspection <strong>complete</strong></p>',
  css: 'p { margin: 0; font-size: 12pt; color: #165f55 }',
  left: 36, top: 48, width: 240, height: 60,
});
await appendHtml(doc, renderPdf, {
  html: '<h1>Field notes</h1><p>The ridge trail opens in June.</p>',
  css: '@page { size: A4; margin: 20mm }',
});
await writeFile('revised.pdf', await doc.save({ updateFieldAppearances: false }), { flag: 'wx' });
```

- `drawHtml` renders one box with Fullbleed, then calls pdf-lib's
  `embedPage` and `drawPage`. Choose an empty area. Distances start at the
  visible top left, in PDF user units (normally points). The helper accounts
  for the crop origin and quarter turns. It rejects out-of-bounds boxes and
  multi-page output. Check for overflow inside unbreakable or fixed-size elements.
- `appendHtml` renders the whole section and copies its pages into the document
  in order. The default limit is 20 added pages. Set `maxPages` to change it.
- Both helpers update the supplied document in memory. Save a new file when
  finished. The original document remains the destination so its existing
  pages stay in place. The form test covers an ordinary text field.
- The inserted text in this example stays selectable. Embedding a page as
  artwork does not transfer its annotations, interactive controls or tags.
  Copying pages does not combine document-level structures such as outlines.
  Check the final PDF in your intended reader.

## Run the browser editor locally

```sh
npm run build
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open [localhost](http://127.0.0.1:8000/). The build copies Fullbleed's
worker, fonts and WebAssembly next to the app. PDF.js draws the saved PDF
on the preview canvas. The download uses the PDF bytes directly.

Use trusted, unsigned, unencrypted files. The demo reads files locally, limits
the original to 10 MB and 100 pages, and starts uploaded PDFs in append mode.
It does not sanitize active PDF content, verify signatures or claim special
PDF profile compliance. Some PDFs use fonts, color profiles or image formats
that the preview may display differently. Fullbleed supports static HTML and
print CSS. Supply the editor's formatting rules explicitly.

The browser uses the same helpers with `createRenderer` from
`fullbleed/browser`. See [app.js](./app.js) for the worker setup, cancellation,
download links and preview. See [the verification script](https://github.com/fullbleed-engine/fullbleed-node/blob/main/examples/pdf-lib/verify.py)
for PDFium pixel checks, text extraction and browser downloads.

# Print a Word draft with Fullbleed

Use Node.js 22 or newer. This starter includes a fictional island itinerary
and your chosen print settings. Your own Word file stays outside this ZIP.

```sh
npm ci --ignore-scripts
node render.mjs
node render.mjs your-draft.docx report.pdf
```

The first render writes `print.pdf`. Pick a new output name on each run.
Installation downloads dependencies. Once installed, rendering works offline.

Change `settings.json` to choose a theme (`atlas`, `studio`, `ink`), paper
(`A4` or `Letter`), text size (`compact`, `regular`, `large`) and page
numbers (`true` or `false`). Edit `layout.mjs` to set margins, type and color.
The converter in `docx.mjs` supplies HTML and image bytes to `renderPdf`
from the pinned Fullbleed package.

## What to check

Use small, trusted, unencrypted DOCX drafts. The reader expects a conventional
Word package with UTF-8 XML. It reflows body text, headings, inline emphasis,
simple lists, page breaks, tables and embedded PNG or JPEG pictures. Fonts,
spacing, pagination, list markers and image placement can differ from Word.
Links are plain text. Check the preview and any warnings before sharing.

Headers, footers, comments, notes, equations, charts, floating layouts,
nested tables and some other Word features are outside the supported subset.
Fields can include old saved results. Accept edits and remove sensitive
content in Word first. This example is not a redaction tool.

Limits include 8 MiB input, 32 MiB expanded, 512 archive entries,
120,000 text characters, 24 pictures totaling 18 megapixels and 50 pages.
The document must use characters supported by the bundled fonts.
See the [source and verification](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/docx).

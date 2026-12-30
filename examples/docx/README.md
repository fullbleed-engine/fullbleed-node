# Print DOCX files with Fullbleed

[Convert a Word draft in the browser](https://fullbleed-engine.github.io/fullbleed-node/docx/) ·
[Word sample](./alder-island.docx) ·
[Printed PDF](https://fullbleed-engine.github.io/fullbleed-node/docx/alder-island.pdf) ·
[Node.js starter](https://fullbleed-engine.github.io/fullbleed-node/docx/fullbleed-docx.zip)

Choose a .docx, pick a print style and review the pages. The browser reads
your draft locally and downloads the same PDF it previewed. The starter
includes the converter, your current settings and an editable example.
Your own draft stays outside the starter.

## Print from a script

From this directory, or after extracting the starter, use Node.js 22 or newer.

```sh
npm ci --ignore-scripts
node render.mjs alder-island.docx walk.pdf
```

To integrate this example, keep the reader modules beside your script.
`readDocx` and `stylesheet` are part of the example. The published npm
package supplies `renderPdf`. The reader uses saxes for XML and Node's
built-in compression support.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { renderPdf } from 'fullbleed';
import { readDocx } from './docx.mjs';
import { stylesheet } from './layout.mjs';

const file = await readFile('alder-island.docx');
const { html, assets, notices } = await readDocx(file,
  (data, size) => inflateRawSync(data, { maxOutputLength: Math.max(1, size) }));
for (const message of notices) console.warn(message);
const css = stylesheet({ paper: 'Letter', theme: 'studio' });
const { pdf } = await renderPdf({ html, css, assets, maxPages: 50 });
await writeFile('itinerary.pdf', pdf, { flag: 'wx' });
```

## What changes

This is a content converter. It sets new fonts, spacing, page numbers and
page breaks. Review tables, lists and pictures. The reader accepts a subset
of WordprocessingML, expects a conventional Word ZIP layout and UTF-8 XML,
and only reads embedded PNG and JPEG images. The browser runs the reader in
a worker. The converted markup goes to the PDF engine and the browser shows
rendered PNG pages. No document links are followed.

Use trusted drafts. The size and complexity checks help bound this example.
Review warnings and compare the PDF with the source before sharing. See
[limits and unsupported features](./START.md#what-to-check). To convert ODT
or use Pandoc's reader, see the [Pandoc workflow](https://docs.fullbleed.dev/guides/pandoc-pdf/).

## Run the browser checks from the repository root

```sh
npm ci --ignore-scripts
npm ci --prefix examples/docx --ignore-scripts
python -m pip install -r tools/browser-requirements.txt
python examples/markdown/prepare.py
node --test examples/docx/docx.test.mjs
node examples/docx/build.mjs
python examples/docx/verify.py --browser chrome
python examples/markdown/serve.py
```

Start with an empty `examples/markdown/output/site` directory. Open
`http://127.0.0.1:8000/docx/`. The hosted checks also run in Firefox and
WebKit. The sample map and fictional itinerary were created for this example.

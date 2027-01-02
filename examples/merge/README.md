# Merge PDFs and add a linked contents page

[Open the editor](https://fullbleed-engine.github.io/fullbleed-node/merge/) ·
[Download the field guide](https://fullbleed-engine.github.io/fullbleed-node/merge/sample.pdf) ·
[Get the project](https://fullbleed-engine.github.io/fullbleed-node/merge/merge-project.zip)

Combine static PDF pages in a browser or a Node.js job. Fullbleed prints a
custom contents page from HTML and CSS. pdf-lib copies the source pages and
adds a link from each contents row to that section. PDF.js draws the preview
from the same bytes you download.

## Run the example

Use Node.js 22.13 or newer. From this directory run

```sh
npm ci --ignore-scripts
npm test
npm run sample
```

Open `result.pdf`. Select **Route map** on page 1 to jump over the trail notes
to the landscape map on page 4. The sample refuses to overwrite an existing file.

## Assemble your own report in Node.js

Save this as `report.mjs` alongside `merge.mjs`, `selection.mjs` and `cover.mjs`.
Supply `overview.pdf` and a `survey.pdf` with at least three pages.
Run `node report.mjs`.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { mergePdfs } from './merge.mjs';

const parts = [
  { name: 'Overview', bytes: await readFile('overview.pdf') },
  { name: 'Survey', bytes: await readFile('survey.pdf'), range: '3, 1-2' },
];
const { pdf, sections } = await mergePdfs(parts, {
  title: 'Site review', style: 'minimal', renderPdf,
});
await writeFile('review.pdf', pdf, { flag: 'wx' });
console.log(sections.map(s => [s.name, s.start]));
```

`mergePdfs` is a helper in this project. Its runtime dependencies are
`fullbleed` and `pdf-lib`. For an existing application copy the three modules
and install the versions in `package.json`.

- File order determines section order. Page numbers start at 1 for each file.
  Omit `range` for every page. Use `4-2` to reverse three pages. Repeating a
  page in one selection is an error.
- With a title, pass a Fullbleed renderer and a name for each section.
  Titles are limited to 48 characters. The default cover uses the landscape
  illustration. Choose `style: 'minimal'` for a low-ink version.
- For a plain merge or one-file extraction use `await mergePdfs(parts)`.
  This path copies only the selected pages and does not run Fullbleed.
- `sections[i].start` is a one-based output page. `sections[i].indices`
  contains zero-based source indices. `total` includes the optional index.

## Run the browser version

Run `npm run build`. Serve `site/` with a static HTTP server that serves
`.wasm` as `application/wasm` and open its localhost address. The browser loads
the runtime, fonts, preview files and example PDFs from the same origin.
Selecting your own PDFs replaces the example. Filenames seed the editable
section names. Review them before sharing the contents page.

## Scope

The example accepts up to 10 files, 24 MiB and 200 total input pages before
selection. It targets ordinary unsigned, unencrypted PDFs. It rejects forms,
non-link annotations and several other interactive features. Original links,
outlines, page labels and accessibility structure are omitted. Complex PDFs
may need other software. Check the downloaded pages in your reader.

Selecting pages can retain other source data in the resulting PDF. Use
dedicated redaction software for sensitive material.

The editor runs in the browser. The Node helper is intended for your own
inputs. Keep resource limits and job isolation in mind before accepting files
from other people.

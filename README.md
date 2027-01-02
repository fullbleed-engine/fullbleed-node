# Fullbleed for Node.js, browsers, and Cloudflare Workers

Generate PDFs with selectable text and optional PNG previews from HTML and CSS,
components, Quill Delta, Tiptap JSON, Markdown with optional TeX equations or data. Fullbleed runs locally with a bundled Rust engine
compiled to WebAssembly and four font faces. MIT licensed.

[Open an invoice PDF](https://docs.fullbleed.dev/assets/node/invoice.pdf) ·
[Try the playground](https://docs.fullbleed.dev/playground/) ·
[Free PDF tools](https://docs.fullbleed.dev/tools/) ·
[Local HTML files](#print-a-local-html-file) ·
[Browser download](#download-an-element-as-a-pdf) ·
[Filled forms](#save-a-filled-html-form-as-a-pdf) ·
[Chart.js](#export-a-chartjs-dashboard) ·
[Quill](#export-quill-to-pdf) ·
[Examples](#examples-by-task) ·
[API](#api) ·
[CSS coverage](https://docs.fullbleed.dev/css-coverage/)

## Install and render

Use Node.js 22 or later.

```bash
npm install fullbleed
```

Save this as `invoice.mjs` and run `node invoice.mjs`.

```javascript
import { writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';

const result = await renderPdf({
  html: '<h1>Invoice NS-1042</h1><p>Consulting: USD 1,200.00</p>',
  css: '@page { size: A4; margin: 20mm } h1 { color: #175c52 }',
  previewDpi: 96,
});
await writeFile('invoice.pdf', result.pdf);
await writeFile('invoice.png', result.previews[0]);
```

Open `invoice.pdf` or `invoice.png`. Inter is the default font. CommonJS
supports `const { renderPdf } = require('fullbleed')`. TypeScript declarations
are included. Use `npm install --save-exact fullbleed` to pin the installed
version for your project.

## Print a local HTML file

Already have a template with a stylesheet and a logo? Run this inside a trusted
project folder to create `reservation.pdf` beside the input.

```sh
npx fullbleed render reservation.html --asset-root .
```

[Download the editable trip pass](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.27.0/trip-pass.zip) ·
[Open the PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.27.0/reservation.pdf) ·
[Read the guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/local-files.md)

The CLI reads linked files only with `--asset-root`. In Node, `renderFile`
defaults to the HTML file's folder. Relative URLs resolve beside the HTML or
CSS file that contains them, including nested `@import` and `@font-face` rules.

```js
import { writeFile } from 'node:fs/promises';
import { renderFile } from 'fullbleed';

const { pdf } = await renderFile('reservation.html');
await writeFile('trip.pdf', pdf);
```

Keep the template, CSS, images and fonts in a trusted, stable directory.
Fullbleed does not run scripts or fetch remote resources.

## Download an element as a PDF

[Try the estimate maker](https://fullbleed-engine.github.io/fullbleed-node/estimate/) ·
[Get the Vite starter](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.22.0/estimate-starter.zip)

In a Vite 7 or 8 app or a webpack 5 build, add a button next to a receipt.

```html
<article id="receipt">
  <h1>Order 1042</h1>
  <p style="color: #175c52">Field journal · $18.00</p>
  <p data-fullbleed-skip>Internal note</p>
</article>
<button id="save" type="button">Download PDF</button>
```

Import the helper in your client module. The bundler includes the engine,
fonts and license notices automatically.

```js
import { downloadPdf } from 'fullbleed/download';

document.querySelector('#save').addEventListener('click', async () => {
  await downloadPdf(document.querySelector('#receipt'), {
    fileName: 'order.pdf',
    copyStyles: true,
    css: '@page { size: A5; margin: 15mm }',
  });
});
```

The worker renders the selected content on this device. Text reflows to the
paper size. `copyStyles` copies selected presentation styles. Use `css` for
print rules and `data-fullbleed-skip` for screen-only sections.
Use `renderElement` from the same module when you only want the bytes.

[Complete example and deployment requirements](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md) ·
[Plain HTML](#use-it-in-a-browser) ·
[External worker for stricter CSP](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/vite.md)

## Save a filled HTML form as a PDF

[Edit a bike repair ticket](https://fullbleed-engine.github.io/fullbleed-node/forms/) ·
[Download the offline example](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.28.0/repair-ticket.zip) ·
[Open the PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.28.0/repair-ticket.pdf)

Use the form you already have. Mark the answers that belong on paper.

```html
<form id="ticket">
  <p><label>Bike <input data-fullbleed-value value="Orbit 42"></label></p>
  <p><label>Ready <input data-fullbleed-value type="checkbox" checked></label></p>
  <label data-fullbleed-skip>Internal note <input></label>
</form>
<button type="button" id="save">Save ticket</button>
```

```js
import { downloadPdf } from 'fullbleed/download';

const ticket = document.querySelector('#ticket');
document.querySelector('#save').onclick = () => downloadPdf(ticket, {
  fileName: 'ticket.pdf',
  copyFormValues: true,
  css: '.fullbleed-value { color: #125844; font-weight: bold }',
});
```

The PDF shows the current answers as searchable, static text. The user can
change the bike name without changing the HTML attribute. Only marked controls
participate. Keep sensitive content outside the print area. For React, use
`<PdfDownloadButton targetRef={formRef} copyFormValues />`.

[Field choices, privacy and stale downloads](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md#save-a-filled-form)

## Export a Chart.js dashboard

[Make a weekly report](https://fullbleed-engine.github.io/fullbleed-node/chartjs/) ·
[Download the starter](https://fullbleed-engine.github.io/fullbleed-node/chartjs/chartjs-starter.zip) ·
[Open the sample PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.25.0/bayline.pdf)

Paste seven days of counts into the editor and save a one-page PDF.
Try changing the start date to see the weekend totals move.

Include canvas charts in a report with selectable headings and totals.
Wait for the charts to finish drawing, then call this from a download button.

```js
import { downloadPdf } from 'fullbleed/download';

await downloadPdf(document.querySelector('#dashboard'), {
  fileName: 'dashboard.pdf',
  copyCanvas: true,
  css: '@page { size: A4; margin: 18mm } .plot { width: 100% }',
});
```

Canvas pixels are opt-in. Each chart becomes a PNG. Put searchable data in
the surrounding HTML. For React, use `<PdfDownloadButton targetRef={report} copyCanvas />`.
For plain HTML, add `data-fullbleed-copy-canvas` to the npm script's print button.

[Chart.js example, Angular options and size limits](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/browser.md#export-a-chartjs-dashboard)

## Export Quill to PDF

[Try the editor](https://fullbleed-engine.github.io/fullbleed-node/quill/) ·
[Download the TypeScript starter](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.26.0/quill-starter.zip) ·
[See the printed handout](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.26.0/paper-planets.pdf)

Pass a Quill instance to print its current contents from a button.

```javascript
import { downloadQuillPdf } from 'fullbleed/quill';

await downloadQuillPdf(quill, { fileName: 'workshop.pdf', theme: 'studio' });
```

In Node.js, pass the saved result of `quill.getContents()` to
`renderPdf(prepareQuill(delta))`. The formatter reads headings, lists,
checklists, line alignment and images without loading Quill on the server.
[Node.js example, print styles and supported Delta formats](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/quill.md)

## Export Tiptap to PDF

[Open Tiptap JSON or start writing](https://fullbleed-engine.github.io/fullbleed-node/tiptap/) ·
[View the sample PDF](https://fullbleed-engine.github.io/fullbleed-node/tiptap/garden.pdf) ·
[Get the React starter](https://fullbleed-engine.github.io/fullbleed-node/tiptap/tiptap-starter.zip)

Pass an editor instance to a download button in Vite or webpack.

```js
import { downloadTiptapPdf } from 'fullbleed/tiptap';

await downloadTiptapPdf(editor, { fileName: 'notes.pdf', paper: 'Letter' });
```

For a stored draft, use `renderPdf(prepareTiptap(json))` in Node.js.
The formatter reads Tiptap JSON without an editor installation.
[React button, Node script and supported content](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tiptap.md)

## Examples by task

[Generate PDF attachments in self-hosted n8n](https://github.com/fullbleed-engine/fullbleed-node/tree/main/extensions/n8n).
Import a workflow for invoices, Markdown reports or HTML workshop passes. The
node runs on your n8n host and returns one binary file per input item.

[Merge PDFs](https://fullbleed-engine.github.io/fullbleed-node/merge/) in your
browser. Reorder pages and add a clickable contents page. Try **Route map** in
the [sample field guide](https://fullbleed-engine.github.io/fullbleed-node/merge/sample.pdf)
or [download the Node.js project](https://fullbleed-engine.github.io/fullbleed-node/merge/merge-project.zip).

[Compare two PDFs](https://fullbleed-engine.github.io/fullbleed-node/compare/) in
your browser. Highlight changes, check a print stylesheet against an approved
PDF and download a visual report. [Run the example locally](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/compare).

[Node.js guide](https://docs.fullbleed.dev/getting-started/node/) ·
[Angular templates](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/angular.md) ·
[Preview HTML and Markdown in VS Code](https://github.com/fullbleed-engine/fullbleed-node/tree/main/extensions/vscode)

Use `fullbleed/browser` for [batches in a browser](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/browser.md) or
[`fullbleed/cloudflare`](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/cloudflare.md)
in a Cloudflare Worker.

Prefer components? [Compose documents with functions or JSX](#compose-documents-with-components)
and export HTML with or without styles using `fullbleed/ui`.

Try a complete project online: [JavaScript + Vite](https://docs.fullbleed.dev/assets/browser-starter/edit-online.html)
or [React + TypeScript](https://docs.fullbleed.dev/assets/react-starter/edit-online.html).
The React project starts with a typed component invoice and editable line items;
the JavaScript project includes HTML/CSS templates. Preview the result and
download a PDF. Each starter also includes a ZIP for local development.

**Using SvelteKit?** [Create a personal print fair program](https://fullbleed-engine.github.io/fullbleed-node/svelte/)
or [get the starter ZIP](https://fullbleed-engine.github.io/fullbleed-node/svelte/fullbleed-sveltekit.zip).
One [Svelte 5 component](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/svelte)
and its print CSS drive the browser preview, the PDF download and a Node endpoint.

Using Vue? The [Vue and TypeScript starter](examples/vue) includes editable
templates, automatic previews, downloads, and a reusable `usePdfPreview` composable.

**Already styled your page?** [Try the receipt](https://fullbleed-engine.github.io/fullbleed-node/button/)
and check **Use the page’s styles**. Add `data-fullbleed-copy-styles` to the
[HTML button](#use-it-in-a-browser) or use `<PdfDownloadButton targetRef={ref} copyStyles />`
in React. The PDF keeps selected colors, type sizes, borders, padding and flex
alignment. Text reflows to fit the paper. [What gets copied](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/browser.md#reuse-the-pages-styles)

**Using Angular?** [Edit a workshop pass](https://fullbleed-engine.github.io/fullbleed-node/angular/)
or [download the Angular CLI project](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.21.0/angular-pass.zip).
Import `FullbleedDownload` from `fullbleed/angular`, give your
receipt a template reference such as `#receipt` and add a download button next to it.
[Set up the worker and print styles](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/angular.md).

```html
<button type="button" [fullbleedDownload]="receipt">Download PDF</button>
```

**Using html2pdf.js?** [Search two exports of the same HTML](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/)
and download both PDFs. The [offline starter](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/searchable-pdf.zip)
keeps your element, paper size and margins for common settings.

**Have a Word draft?** [Turn a DOCX into a PDF in your browser](https://fullbleed-engine.github.io/fullbleed-node/docx/).
Choose a print style, review the pages and [reuse the converter in Node.js](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/docx).
Text and pictures reflow, so the layout can differ from Word.

**Have an Excel workbook?** [Open an XLSX file locally](https://fullbleed-engine.github.io/fullbleed-node/xlsx/),
choose a worksheet and the columns to print, then download the PDF and a Node.js
project. [Reuse your layout](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/xlsx)
when the next workbook arrives.

**Printing CSV or TSV?** Start with a UTF-8 file with a header row.
Use Node.js 22 or newer. The first command prints every column to `orders.pdf`.
The second makes a separate pick list with just two fields, in the order you specify.

```sh
npx fullbleed csv orders.csv
npx fullbleed csv orders.csv --column Order --column Quantity -o pick-list.pdf
```

[Make mailing labels](https://fullbleed-engine.github.io/fullbleed-node/labels/) ·
[Make certificates in bulk](https://fullbleed-engine.github.io/fullbleed-node/certificates/) ·
[Try the CSV editor](https://fullbleed-engine.github.io/fullbleed-node/csv/) ·
[Use a pipeline or print from JavaScript](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/cli.md#print-csv-and-tsv)

[Print a Jupyter notebook](https://fullbleed-engine.github.io/fullbleed-node/notebook/) with saved charts and tables. Select cells or hide code, then take the [Node converter](https://fullbleed-engine.github.io/fullbleed-node/notebook/fullbleed-notebook.zip) into your own project. [Compare the report and review copies](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/notebook).

[Turn JSON Resume into a PDF](https://fullbleed-engine.github.io/fullbleed-node/resume/) with editable fields, three layouts and a Node project that prints the same data locally. [See the example PDF](https://fullbleed-engine.github.io/fullbleed-node/resume/example.pdf).

**Exporting a table?** Choose the fields you want to share. Headings repeat
on each page, and wide tables carry the first column onto the next group of
columns. [Try a React table](https://fullbleed-engine.github.io/fullbleed-node/table/) or
[style a report and export filtered rows](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tables.md).

```js
import { renderTablePdf } from 'fullbleed';
import { writeFile } from 'node:fs/promises';

const rows = [{ sku: '0017', item: 'Maple stand', units: 12, cost: 4 }];
const { pdf } = await renderTablePdf(rows, {
  title: 'Pick list',
  columns: ['sku', 'item', { key: 'units', header: 'Qty', align: 'right' }],
});
await writeFile('pick-list.pdf', pdf);
```

**Already have a PDF?** [Place HTML on a page or add a section](https://fullbleed-engine.github.io/fullbleed-node/pdf-lib/).
[Copy the pdf-lib helper](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/pdf-lib)
to use a rich-text editor's HTML in a Node.js or browser app.

**Using AG Grid Community?** [Try a packing list](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/)
with all filtered rows, the current page or a selection across pages.
[Add a PDF button](examples/ag-grid/README.md#add-a-button-to-an-existing-grid)
or [download the TypeScript starter](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/ag-grid-fullbleed.zip).

**Using MUI X Data Grid?** [Export filtered or selected rows](https://fullbleed-engine.github.io/fullbleed-node/mui/)
from a real React grid. [Copy the TypeScript helper](examples/mui/gridPdf.ts)
or [download the starter](https://fullbleed-engine.github.io/fullbleed-node/mui/mui-grid-project.zip).

**Adding PDF export to a React dashboard?** [Try a Recharts chart](https://fullbleed-engine.github.io/fullbleed-node/recharts/)
or [open the one-page PDF](https://fullbleed-engine.github.io/fullbleed-node/recharts/cycling.pdf).
Edit the counts and download a report with vector bars, a line and searchable text.
[Copy the chart helper](examples/recharts/chart-svg.js) or [get the full project](examples/recharts).

**Printing a React component?** [Edit a ticket](https://fullbleed-engine.github.io/fullbleed-node/react/)
or [download the project](https://fullbleed-engine.github.io/fullbleed-node/react/fullbleed-react.zip).
Use `PdfDownloadButton` with a ref in the browser, or call
`renderReactPdf(<Ticket {...data} />, { css })` in Node.js.
[React setup, class names and print CSS](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/react.md)

**Using Tailwind CSS?** [Paste your own HTML](https://fullbleed-engine.github.io/fullbleed-node/tailwind/)
to print it in your browser. Or [make a certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/)
and download its HTML. In a folder without a `certificate.pdf`, run

```sh
npx fullbleed render certificate.html --tailwind
```

For React, use `renderReactPdf(<Certificate />, { tailwind: true })` on Node
or `<PdfDownloadButton targetRef={ref} tailwind />` in the browser.
The bundled Tailwind v4 compiler sees the classes the component actually rendered,
including `print:hidden`. Supply `css` for page rules and custom styles.
[Examples and limits](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tailwind.md)

**Adding a PDF download to a plain HTML page?** [Try the editable receipt](https://fullbleed-engine.github.io/fullbleed-node/button/)
or [get the example ZIP](https://fullbleed-engine.github.io/fullbleed-node/button/fullbleed-button.zip).
Use the offline script from the ZIP, or load the smaller `dist/button.js`
from a [hosted copy of the npm package](#use-it-in-a-browser).
Point a button at an article or template and [give it a print stylesheet](examples/button).

## Convert Markdown to PDF

[![Print PDF with Fullbleed](https://fullbleed-engine.github.io/fullbleed-node/print-pdf.svg)](https://fullbleed-engine.github.io/fullbleed-node/#github=fullbleed-engine/fullbleed-node/blob/main/pdf/examples/notes.md&theme=studio&paper=Letter)
[Print the sample field guide](https://fullbleed-engine.github.io/fullbleed-node/#github=fullbleed-engine/fullbleed-node/blob/main/pdf/examples/notes.md&theme=studio&paper=Letter)
or choose **From GitHub** to open your own public README. Pick a section and
use [**Copy README badge**](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/markdown#add-a-print-pdf-badge-to-a-public-github-project)
to give readers a printable copy.

For equations, [print TeX in Markdown](#print-tex-in-markdown) with
`--math` or [try the physics handout in the browser](https://fullbleed-engine.github.io/fullbleed-node/#math).

[Print a Mermaid flowchart and sequence diagram](https://fullbleed-engine.github.io/fullbleed-node/#mermaid).
Edit the code blocks and choose **Download PDF**, or **Export project** to
rebuild the diagrams from Markdown in Node.js. This option belongs to the
[web editor and its exported project](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/markdown#print-mermaid-diagrams).
The standard Markdown CLI prints fenced code as text.

For pull requests, [download the GitHub Actions workflow](https://github.com/fullbleed-engine/pdf-action/releases/download/v1.0.0/print.yml)
and save it as `.github/workflows/print.yml`. It attaches a PDF of your README.
[Choose another document or check a reviewed PDF](https://github.com/fullbleed-engine/pdf-action/tree/v1.0.0).

With Node.js 22 or newer, run this in a directory containing a UTF-8 README.

```sh
npx fullbleed markdown README.md
```

Open `README.pdf` beside the source. Try a second version with a sans-serif
heading, black ink and US Letter paper. The first PDF stays intact.

```sh
npx fullbleed markdown README.md --theme ink --paper Letter -o handout.pdf
```

[Preview Markdown beside your editor in VS Code](https://github.com/fullbleed-engine/fullbleed-node/tree/main/extensions/vscode),
[try it in your browser](https://fullbleed-engine.github.io/fullbleed-node/)
or [see the CLI guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/cli.md#convert-markdown).
The `field`, `studio` and `ink` themes include tables, page numbers, lists,
quotes and wrapped code. Add print rules with `--css print.css`.

Images are opt-in. For `![Sales](charts/sales.png)`, add
`--asset charts/sales.png=charts/sales.png`. Missing images print as labels
with a warning. Use `--strict-images` to fail instead. Raw HTML prints as
text and links print their labels.

### Use Markdown in JavaScript

Install with `npm install fullbleed`. Save this as `handout.mjs` next to
`README.md` and run `node handout.mjs`. It creates `notes.pdf`.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { prepareMarkdown } from 'fullbleed/markdown';
import { renderPdf } from 'fullbleed';

const text = await readFile('README.md', 'utf8');
const { document, skippedImages } = prepareMarkdown(text, { theme: 'studio' });
if (skippedImages) console.warn('Images printed as labels', skippedImages);
const { pdf } = await renderPdf(document);
await writeFile('notes.pdf', pdf, { flag: 'wx' });
```

Pass `paper`, `css`, `images` (relative names mapped to PNG or JPEG bytes)
or `font` (a `{ name, data }` body font) in the same options object. You can
also pass `document` to the browser renderer. The parser loads only when
you import `fullbleed/markdown` or invoke the Markdown command.

### Print TeX in Markdown

In [VS Code](https://github.com/fullbleed-engine/fullbleed-node/tree/main/extensions/vscode#print-markdown-with-tex-equations),
open **Fullbleed: Try the TeX PDF Sample** or check **TeX math** in the
Markdown preview. Edit a formula and save the PDF from the preview.

For the CLI, save this as `physics.md`, or [download a complete worksheet](https://raw.githubusercontent.com/fullbleed-engine/fullbleed-node/main/examples/markdown/math/sample.md).

```md
# Time a pendulum

How long does it take a pendulum of length $L$ to swing out and back?

$$
T = 2\pi \sqrt{\frac{L}{g}}
$$
```

Generate `physics.pdf` with Node.js 22 or newer.

```sh
npx fullbleed markdown physics.md --math
```

After `npm install fullbleed`, save this as `physics.mjs` next to the
Markdown file and run `node physics.mjs`. It creates `worksheet.pdf`.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { prepareMarkdownWithMath } from 'fullbleed/markdown';
import { renderPdf } from 'fullbleed';

const source = await readFile('physics.md', 'utf8');
const { document } = await prepareMarkdownWithMath(source);
const { pdf } = await renderPdf(document);
await writeFile('worksheet.pdf', pdf, { flag: 'wx' });
```

Use `$...$` inline, `$$...$$` for display equations, or fenced blocks
marked `math`. Keep literal dollars in code or escape them as `\$`.
The async helper accepts the same options as `prepareMarkdown` and works
in CommonJS and browser bundles. Both the flag and the helper load the
bundled MathJax converter locally. Ordinary Markdown keeps its original
dollar handling.

The converter supports common TeX and AMS commands, up to 80 equations
of 1,024 characters each. Oversized formulas and unsupported commands can
stop conversion. Split wide expressions into smaller blocks. Equations
print as vector outlines. Keep the Markdown to edit or copy the math.

## Try an editable invoice

In a new directory with **Node.js 22 or newer**, run one command.

```sh
npx fullbleed demo
```

Open `fullbleed-demo/invoice.pdf` or its preview, `page-1.png`. The new
directory contains the HTML, CSS and a small Node project pinned to the version
that generated the invoice. To keep two copies, run `npx fullbleed demo second`.

Edit `invoice.html` or `invoice.css` inside `fullbleed-demo`. From the parent
directory, render a second PDF with the original still available for comparison.

```sh
npx fullbleed render fullbleed-demo/invoice.html --css fullbleed-demo/invoice.css -o revised.pdf
```

## Render PDFs in automation

To keep a failed renderer from taking down the CLI, put it in a child process.
This example uses the demo files and writes a PDF only if the child exits
successfully and the document fits on one page.

```sh
npx fullbleed render fullbleed-demo/invoice.html --css fullbleed-demo/invoice.css --isolation process --max-pages 1 --timeout-ms 30000 -o checked.pdf
```

Use `-` for HTML on stdin and `-o -` for PDF bytes on stdout. Diagnostics go
to stderr. The default is `--isolation worker`, a 30,000 ms render deadline
and a maximum of 1,000 pages. The deadline starts after the input files are
read. The engine checks the page count after layout. Process isolation adds
startup time and provides no sandbox for untrusted code.

A failed render leaves existing output untouched, even with `--force`.
Exit status 1 indicates a render or file error and 2 indicates incorrect
command usage. For a CI example, see the
[Markdown and HTML PDF action](https://github.com/fullbleed-engine/fullbleed-node/tree/main/pdf).

## A designed invoice

![Northstar invoice with cream paper, serif typography, green tables, and an orange accent.](https://docs.fullbleed.dev/assets/showcase/invoice-1.png)

The [runnable example](https://github.com/fullbleed-engine/fullbleed-node/blob/main/examples/invoice.mjs)
uses the same invoice sources as `npx fullbleed demo` and
the bundled Inter, DM Serif Display, and Bebas Neue families. It escapes the
customer name before inserting it into HTML. The data is fictional.

From a source checkout, after the build steps below:

```bash
npm run example
```

Open `output/invoice/invoice.pdf` and `page-1.png`. The [three-page report
sources](examples/report.html) demonstrate pagination, tables, and vector artwork.

## Compose documents with components

Use named components, typed props, ordinary conditions and arrays, and reusable
styles. Set paper size and margins with `pageStyle: { size: 'A4', margin: '20mm' }`.
Styled HTML exports include the [page style](docs/components.md#paper-size-and-margins).
Plain JavaScript functions need no React runtime or build step.

```javascript
import { writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { Document, Heading, Paragraph, Strong, Stack, StyleSheet } from 'fullbleed/ui';

const Line = ({ label, amount }) => Paragraph(Strong(label), ': ', amount);
const invoice = Document({ title: 'Invoice', pageStyle: { size: 'A4', margin: '20mm' }, styles: new StyleSheet({
  h1: { color: '#175c52' },
}) }, Stack({ gap: '12pt' },
  Heading({ level: 1 }, 'Invoice NS-1042'),
  Line({ label: 'Consulting', amount: 'USD 1,200.00' }),
));
const result = await invoice.renderPdf(renderPdf, { previewDpi: 96 });

await writeFile('invoice.pdf', result.pdf);
await writeFile('invoice.png', result.previews[0]);
console.log(`${result.pages} page; engine ${result.engineVersion}`);
```

The [component guide](docs/components.md) includes JavaScript and TSX versions of
a designed invoice, `className` styling, and HTML export with or without styles.
The optional JSX/TSX runtime works with each renderer. Importing `fullbleed/ui`
does not load the PDF renderer or add JavaScript to exported HTML.

## Use it in Next.js

For a web application, start with the [Next.js PDF download example](examples/nextjs).
It includes a designed invoice, an App Router handler, production build settings
for the worker and bundled assets, and a standalone-server verification script.
The route bounds rendering and returns private PDF attachments from fictional
data; connect your own authenticated record lookup when adapting it.

## Use it in a browser

For a plain page, serve the package's `dist/` and `assets/` directories
under `/fullbleed/` over HTTPS or localhost. Include one classic script.

```html
<article id="order"><h1>Order 1042</h1><p>Field journal · $18.00</p></article>
<button type="button" data-fullbleed="order" data-fullbleed-copy-styles
        data-fullbleed-file="order.pdf">
  Download PDF
</button>
<script defer src="/fullbleed/dist/button.js"></script>
```

Clicking the button loads the engine and four fonts from the package host,
checks their hashes and renders the selected markup in a worker. Fullbleed
sends no document data to that host. Remove `data-fullbleed-copy-styles` to
use the default markup and inline styles. Add `data-fullbleed-style` to choose
a print stylesheet by ID. Keep private data outside the selected element. [Hosting and privacy](docs/browser.md#hosting-the-button)

### With a bundler

For one element or an HTML string, [use `fullbleed/download`](#download-an-element-as-a-pdf).
For batch rendering or a separate worker file, add `fullbleed/vite` to
your existing Vite 7 or 8 config. It serves
the worker, WebAssembly and fonts in development and includes them in the
production client build. [Make a downloadable event ticket](docs/vite.md).

```js
import { fullbleed } from 'fullbleed/vite';

export default { plugins: [fullbleed()] };
```

For sites under a path like `/shop/`, set the renderer's `assetBaseUrl` to
`import.meta.env.BASE_URL + 'fullbleed/'`.

For React, use the [React and TypeScript starter](examples/react) with a
component-authored invoice, automatic previews, editable data, cancellation and
a reusable preview hook. Its dedicated print TSX files use Fullbleed's JSX runtime.

Start with the [complete browser application](examples/browser): editable HTML/CSS,
invoice and report designs, previews, cancellation, and PDF downloads.

If you aren't using the plugin, copy the runtime into the static directory.

```sh
npx fullbleed-browser-assets public/fullbleed
```

Then use the separate browser entry from a page served over HTTPS or localhost:

```javascript
import { createRenderer } from 'fullbleed/browser';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });
const result = await renderer.renderPdf({
  html: '<h1>Your document</h1>',
  css: 'h1 { color: #175c52 }',
  maxPages: 20,
});
const pdf = new Blob([result.pdf], { type: 'application/pdf' });
```

The result uses browser byte arrays. The worker loads the shipped engine/fonts
from your site and renders locally, with cancellation, deadlines and structured
errors. See the [browser API, download example and hosting requirements](docs/browser.md).

## Fonts and assets

Supply file bytes explicitly. Additional fonts are registered alongside the
bundled fonts; use their actual family names in CSS. Asset names are relative to
the virtual `assets/` directory:

```javascript
import { readFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';

const result = await renderPdf({
  html: '<img src="assets/brand/logo.svg"><h1>Quarterly report</h1>',
  css: "body { font-family: 'Your Font Family', Inter } img { width: 80pt }",
  fonts: [await readFile('your-font.ttf')],
  assets: { 'brand/logo.svg': await readFile('logo.svg') },
});
```

To preserve a filename used by a CSS `@font-face` alias, pass a named font:

```javascript
const result = await renderPdf({
  html: '<h1>Your brand</h1>',
  css: '@font-face { font-family: Brand; src: url("fonts/brand.ttf") } body { font-family: Brand }',
  fonts: [{ name: 'brand.ttf', data: await readFile('brand.ttf') }],
});
```

Named fonts work in Node.js, browsers, and Workers from 0.8.5. Names are unique
TTF/OTF filenames without folders, up to 120 characters; spaces and Unicode are
supported. Plain byte arrays continue to use the font's intrinsic family names.
Both forms are copied when the job is accepted and count toward the same asset
limit. A font file does not also need to be included in `assets`.

From 0.9.1, page headers and footers can use these same CSS aliases, including
fallback lists and inherited weights. Their typography inherits from `html`,
then `@page`, then the margin box. A font applied only to `body` does not
set the page-header font. Use `defaultStyles: false` when your document
should inherit its body font from `html`.

The WebAssembly engine sees an in-memory filesystem containing the supplied
inputs and bundled fonts. It does not fetch remote URLs or read application files.
Use the asset map or data URIs for document images. Render and review previews
when adapting a template; unsupported CSS or an unavailable asset can affect output.

Use registered font families in CSS. The engine can substitute an unavailable
family. Its missing-glyph report checks resolved fonts and is not an exhaustive
font-substitution or visual-validation report.

Native previews of unembedded Standard 14 fonts use fixed, bundled OFL outline
substitutes starting with 0.3.2. Register your chosen font files for a specific
branded appearance in both the PDF and its preview. The [Standard 14 checks](docs/standard-font-previews.md)
cover the twelve Latin faces, an embedded-font control, and the blank-preview
failure in public 0.3.1. Font provenance and complete license notices ship with
both the npm package and copied browser runtime.

## Generate a batch from one template

Use `renderPdfBatch()` for notices, letters, invoices, or statements that share a
design. The engine compiles the template once per request and returns one PDF in
record order, with page ranges and selected-font character reports:

```javascript
import { writeFile } from 'node:fs/promises';
import { renderPdfBatch } from 'fullbleed';

const result = await renderPdfBatch({
  html: '<h1>Account {{account}}</h1><p>{{message}}</p>',
  css: '@page { size: A5; margin: 18mm } h1 { color: #175c52 }',
  records: [
    { account: '1042', message: 'Your account is up to date.' },
    { account: '1043', message: 'Your next review is scheduled for November.' },
  ],
});
await writeFile('notices.pdf', result.pdf);
for (const row of result.records) {
  console.log(`Record ${row.recordIndex}: pages ${row.pageOffset + 1}–${row.pageOffset + row.pageCount}`);
}
```

`layout: 'reflow'` is the default: longer text can wrap and add pages. Choose
`layout: 'fixed'` for values that fit the compiled geometry; it retains the
template's layout and selected fonts. Records contain plain strings, including
literal `<` and `>` characters. Format numbers and dates in your application.
Every record must have the same own enumerable fields, exactly matching the
template's text bindings. Use ordinary renders for changes to document structure,
image sources, attributes, or CSS.

Component-authored templates use the same batch function:

```javascript
import { renderPdfBatch } from 'fullbleed';
import { Document, Heading, Paragraph } from 'fullbleed/ui';

const notice = Document(Heading('Account {{account}}'), Paragraph('{{message}}'));
const result = await notice.renderPdf(renderPdfBatch, {
  records: [{ account: '1042', message: 'Your account is up to date.' }],
});
```

Each `result.records` entry has zero-based `recordIndex` and `pageOffset`, a
`pageCount`, and a `missingGlyphs` array. Missing characters reject the batch by
default. With `allowMissingGlyphs: true`, inspect each entry's `codepoint`, `char`,
`count`, and `fontsTried` before accepting the PDF. `fontsTried` identifies the
first selected registered font where the character was absent. The top-level
`missingGlyphs` number counts distinct missing code points across all records.
These checks exclude Base-14 fonts and text in images; they do not establish
correct shaping, layout, accessibility, or PDF conformance.

Batches accept the other rendering options, including previews and the combined
`maxPages` limit. Up to 10,000 records are accepted. HTML, CSS, and all record
keys/values share the 4,000,000 UTF-8 byte budget (1,000,000 in Cloudflare).
The PDF, reports, and optional previews remain in memory; split large workloads
according to your host's memory and CPU budget. Compilation is per request.
The browser renderer exposes `renderer.renderPdfBatch()` and Cloudflare exports
`renderPdfBatch` from `fullbleed/cloudflare`.

## Limit concurrent renders

Create one queue per application process and reuse it across requests. Set
`isolation: 'process'` once to keep each render in a separate child process.
HTML, table and batch requests share the same capacity.

```javascript
import { createRenderQueue } from 'fullbleed';

const documents = createRenderQueue({ isolation: 'process', concurrency: 2, maxQueue: 4 });
const result = await documents.renderTablePdf(
  [{ order: 'NS-1042', total: '$1,200.00' }],
  { title: 'Orders', columns: ['order', 'total'], timeoutMs: 30_000 },
);
// Return result.pdf from your request handler.
// At application shutdown, cancel outstanding work and await cleanup:
await documents.close();
```

This queue admits two active renders and four waiting requests. Further requests
reject with `QUEUE_FULL`, so a server can return a busy response. Waiting jobs
can be aborted and their deadlines include the wait. Slots stay occupied until
their worker or child process has exited. `close()` rejects new work, cancels
accepted jobs with `QUEUE_CLOSED`, and waits for cleanup.

Choose limits for your host and document sizes. The queue bounds job counts, not
total memory, and each application process has its own queue. It is an in-memory
admission control; use your application's durable job system for persistence and
delivery. See the [queue guide and retained checks](docs/render-queue.md) and the
[six-invoice batch example](examples/render-queue.mjs).

## API

This section describes the Node entry. The browser entry returns browser byte
arrays through a configured renderer; see its [API guide](docs/browser.md).

`await renderFile(path, options)` reads local HTML and returns the same result as
`renderPdf`. Use `assetRoot` for a shared directory and `cssFile` for a final
stylesheet. `await prepareFile(path, { assetRoot, cssFile, signal })` returns
`{ html, css, assets, fonts }` for a render queue or in-memory edits.
[File inputs and limits](docs/local-files.md)

`await renderPdf(options)` returns `{ pdf, previews, pages, missingGlyphs,
engineVersion }`. PDF and PNG values are Node `Buffer` objects. Previews are
generated from the finalized PDF and are empty when disabled.

The report example uses gradient chart fills. Its finalized PDF previews and
separate linear, translucent, and hard radial fixtures are checked against the
native engine.

| Option | Behavior |
| --- | --- |
| `html` | Required nonempty HTML string. |
| `css` | CSS string; defaults to empty. |
| `defaultStyles` | Default `true`: prepend `body { font-family: Inter; }`. Set `false` to pass CSS unchanged; bundled fonts remain available. |
| `fonts` | Array of font bytes (`Uint8Array`/`Buffer`) or `{ name, data }` objects that preserve TTF/OTF filenames for CSS aliases. |
| `assets` | Map relative asset names to nonempty byte arrays. |
| `previewDpi` | `0` disables previews; otherwise an integer from 36 to 300. |
| `maxPages` | Reject larger documents. Default: 1000. |
| `timeoutMs` | Deadline including initial engine loading. Default: 30000 ms. |
| `signal` | An `AbortSignal` to cancel rendering. |
| `isolation` | `'worker'` (default) or `'process'` for a separate Node process per call. |
| `allowMissingGlyphs` | Default `false`: reject engine-reported missing glyphs. |

Rendering runs in a dedicated worker. Concurrent calls use separate workers and
document state. The returned promise waits for that worker to exit on success,
render failure, timeout, or cancellation. Awaiting jobs in sequence therefore
does not overlap their worker lifetimes. A timeout or abort starts termination;
settlement includes the time needed to stop the worker.

Use `isolation: 'process'` when a render-process failure should become a rejected
request while the calling application stays running. This mode runs the engine
and its worker in a fresh Node process, and waits for process exit and IPC
disconnection before settling. It requires a host that permits child processes
and adds startup and memory overhead. It does not pool processes or retry jobs.
See the [guide and failure checks](docs/process-isolation.md).

Bound concurrency in a server according to its available memory;
each worker's WebAssembly memory has a 512 MiB ceiling. HTML and CSS together are
limited to 4,000,000 UTF-8 bytes; supplied fonts and assets together to 64 MiB.
Preview images can use substantially more memory than PDF-only rendering.

```javascript
import { FullbleedError, renderPdf } from 'fullbleed';

try {
  const result = await renderPdf({
    html: '<h1>Monthly statement</h1>',
    maxPages: 20,
    timeoutMs: 10_000,
    isolation: 'process',
    signal: AbortSignal.timeout(8_000),
  });
  // Return result.pdf from your HTTP handler, or write it to your storage.
} catch (error) {
  if (error instanceof FullbleedError) console.error(error.code, error.message);
  else throw error;
}
```

Error codes include `INVALID_INPUT`, `MISSING_GLYPHS`, `PAGE_LIMIT`, `TIMEOUT`,
`ABORTED`, `ENGINE_LOAD_FAILED`, `ENGINE_LIMIT`, `RENDER_FAILED`,
`PREVIEW_FAILED`, `WORKER_FAILED`, and `PROCESS_FAILED`. If a worker's exit event
triggers `WORKER_FAILED`, `error.exitCode` records its status. Check for
`undefined` since a worker can exit with code zero without sending a result.
Process failures may include `exitCode` and `signal`. Failed or cancelled
calls do not return a partial PDF. Caller-owned asset buffers are copied
when a call starts.

`createRenderQueue({ concurrency?, maxQueue?, isolation? })` exposes `renderPdf()`,
`renderTablePdf()` and `renderPdfBatch()` with their standalone arguments and
results. Set `isolation` to require that mode for every job. A conflicting
request rejects with `INVALID_INPUT`. Omit it to keep per-job selection and
the worker default. Defaults are one active render and sixteen waiting
jobs. `maxQueue: 0` rejects buffering. Accepted calls snapshot their strings and
asset/font bytes immediately. The queue adds `QUEUE_FULL` and `QUEUE_CLOSED`,
read-only `activeCount`, `pendingCount`, and `closed` properties, and an
idempotent asynchronous `close()` method. It does not reuse workers or change
the standalone `renderPdf()` concurrency behavior.

This API covers ordinary document generation and previews. It does not expose
PDF/A, PDF/UA, PDF/X, template overlays, or compiled VDP. Use the
[Python or Rust APIs](https://docs.fullbleed.dev/) for those workflows and their
verification requirements. Unknown options are rejected. Fullbleed uses static
HTML/CSS for print layout; it does not execute document JavaScript or reproduce
arbitrary browser pages.

## Release notes and verification

Version 0.28.0 adds [opt-in form values](#save-a-filled-html-form-as-a-pdf)
to mounted browser elements. A download checks the chosen answers again after
rendering. The engine stays at 2.5.51.

Version 0.27.0 adds [local HTML templates](#print-a-local-html-file)
with linked CSS, images and fonts to the CLI and Node API.

Version 0.26.0 adds [Quill PDF export](#export-quill-to-pdf) for editor instances
and saved Deltas in Node.js and browsers.

Version 0.25.0 adds [canvas export](#export-a-chartjs-dashboard) for
browser downloads, React and Angular. Canvas capture is off by default.

Version 0.24.0 prints Tiptap editor content and saved JSON in the browser
and Node.js. [Export a draft](#export-tiptap-to-pdf) with headings, lists,
tasks, images, tables and manual page breaks.

Version 0.23.0 adds [Markdown equations](#print-tex-in-markdown) to the
CLI and JavaScript API. The bundled converter includes Apache-2.0 and
MIT notices in `dist/markdown-math.mjs`.

Version 0.22.0 adds [`fullbleed/download`](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md)
for printing one element or rendering trusted HTML in Vite and webpack.
The existing browser, framework and Node entry points remain available.

Version 0.12.1 reports the worker’s exit status on `WORKER_FAILED`, including
when the worker throws after sending a PDF. Check `error.exitCode` even when
it is zero. A worker can exit cleanly without returning a document.
[Process isolation](docs/process-isolation.md) also passes this status back
when the render child exits cleanly.

Version 0.12.0 adds [Markdown to PDF](#convert-markdown-to-pdf) to the CLI and JavaScript API.

Version 0.11.0 adds [process isolation and limits for the CLI](#render-pdfs-in-automation).
Version 0.10.0 added the editable demo and local HTML rendering. The Node
API waits for a successful worker exit before returning a document.

The package uses the published **Fullbleed 2.5.51** engine. Run
`npx fullbleed --version` to see the installed package and engine versions.

A winning `font-family` declaration replaces an earlier variable-based
family. If its variable cannot resolve, the text inherits its parent
family instead of reviving a declaration that lost the cascade.

Numbering continues through `display: contents` wrappers, including their
children and pseudo-elements. Selectors and inherited styles retain their
document-tree ancestry.

Generated CSS counter labels follow document order, including a closing
`::after` label that counts the preceding items. This applies to ordinary
PDF rendering and fixed or reflow batches. See the
[counter authoring guide](https://github.com/fullbleed-engine/fullbleed-official/blob/v2.5.51/docs/generated-content.md)
for an example and the remaining scope and list-marker limitations.

Version 0.8.7 corrects [radial-gradient endpoint colors and opacity](docs/radial-gradients.md)
and invalid zero-width gradient stitching intervals. The public JavaScript API
and isolation options are unchanged.

Version 0.8.6 fixes [authored whitespace and wrapping in code blocks](docs/preformatted-whitespace.md).
A `pre` block with `white-space: pre-wrap` can wrap within the page; long tokens
can use `overflow-wrap: anywhere`. Default `pre` and explicit no-wrap policies
retain their behavior. Documents requesting wrapping may gain pages.

Version 0.8.4 fixes [text decorations across spaces](docs/text-decorations.md).
Underlines, overlines and strikethroughs continue across interior word spaces;
nested spans retain the ancestor decoration, while collapsed line edges and
atomic inline boxes keep their intended boundaries.

Version 0.8.3 fixes [CSS-generated quotation marks](docs/generated-quotes.md)
in nested inline, block, inline-block and `display: contents` elements.
Silent quotation tokens and layout measurement now preserve document-order
quotation depth.

Version 0.8.2 fixes [wrapping inside narrow tables](docs/table-wrapping.md):
Japanese text and Latin text using `word-break: break-all`, `overflow-wrap: anywhere`
or `line-break: anywhere` fit the authored column width, including nested spans
and paragraphs. Explicit child widths and intentional no-wrap content keep their
minimum widths.

Version 0.8.1 brings the stable engine's [pagination correction](docs/pagination.md):
auto-height tables and containers with clipping can continue across PDF pages.
Explicitly sized clipping viewports keep their existing behavior.

Package archives and retained PDF/PNG checks are attached to each
[GitHub release](https://github.com/fullbleed-engine/fullbleed-node/releases).
[Installation records](https://github.com/fullbleed-engine/fullbleed-node/tree/main/verification)
describe published-package checks, including output hashes and failure recovery.
Use the record for the version you are evaluating.

<details>
<summary>Earlier releases</summary>

Version 0.8.0 adds the optional Workers entry with bundled engine/font imports,
shared input validation, and component authoring. It computes inside the Worker
isolate, with CPU limits owned by Cloudflare. The [Workers guide](docs/cloudflare.md)
covers local Windows/Linux checks and a hosted Playground smoke test: six invoices
produce identical PDF bytes in both environments. Production resource limits and
Free-plan suitability still need qualification in your own deployment.

Version 0.7.1 brought the stable engine's SVG stylesheet and inset-shadow fixes to
Node.js and browser workers. The [paint checks](docs/engine-2.5.29.md) cover
stylesheet selectors, inherited SVG colors and opacity, and clipped, blurred,
translated and negative-spread inset shadows. The component and static HTML APIs
remain unchanged. The pinned engine also reads supported embedded `<style>` sheets;
see [component HTML export](docs/components.md#export-html-with-or-without-styles).

Version 0.7.0 added [static HTML export with or without styles](docs/components.md#export-html-with-or-without-styles):
`doc.toHtml({ includeStyles: true })` embeds the document stylesheet;
`doc.toHtml({ includeStyles: false })` removes CSS while preserving class names
and content. Documents, fragments and JSX use the same export options. Importing
`fullbleed/ui` does not load the PDF renderer or add JavaScript to the output.

Version 0.6.0 added component authoring, attached stylesheets and explicit document
rendering. The [component guide](docs/components.md)
includes zero-build JavaScript and TSX versions of a complete designed invoice.

Version 0.5.1 brought the engine's hidden-text and font-decoration fixes to both
JavaScript entries. Script/style elements and `display:none` descendants stay
hidden, while explicit author display overrides remain supported. Font-selected
decoration thickness uses the selected face's metrics. The
[engine update checks](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/engine-2.5.24.md)
cover source/control PDFs, font metrics, and browser downloads.

Version 0.5.0 adds `defaultStyles: false` to both JavaScript entries. Use it to
preserve a template's original CSS, including font inheritance from `html`,
low-specificity selectors, and cascade layers. Existing calls keep the Inter
body rule. [Retained styling checks](docs/default-styles.md) cover both choices.

Version 0.4.1 brought the engine's recent layout fixes to both JavaScript entries.
The [engine update checks](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/engine-2.5.22.md)
cover nested counters, clipped effects, border-image tiling, and floated initials
with independent text, color, and Chrome print expectations.

</details>

## Build and verify from source

For JavaScript-only changes, contributors can reuse the checksum-pinned published
engine with Node.js 22.12+ or 24 and Python 3.11+. This verifies the unchanged Rust inputs,
fonts, package and engine bytes, then rebuilds the JavaScript bundles. The independent
PDF checks use the test-only readers below. Package users need neither Python nor
a compiler. See [engine reuse and native builds](docs/engine-reuse.md).

```bash
npm ci --ignore-scripts
npm ci --prefix angular --ignore-scripts
python tools/prepare-engine-baseline.py --native-evidence
npm run build:reuse -- --baseline-dir target/published-engine-baseline/baseline --tarball target/published-engine-baseline/fullbleed-0.9.5.tgz
npm test
npm run check:types
npm run verify:native -- --native-baseline target/published-engine-baseline/native-evidence --summary
npm run verify:pack
python -m pip install pypdf==6.19.0 pypdfium2==5.14.0 fonttools==4.65.0 pillow==12.3.0
npm run verify:text
npm run render:page-styles
npm run verify:page-styles
npm run render:fonts
npm run verify:fonts
npm run render:families
npm run verify:families
npm run verify:browser:prepare
python -m pip install -r tools/browser-requirements.txt
python -m playwright install chrome firefox webkit
python tools/check-browser.py --browser chrome --label local
python tools/check-browser.py --browser firefox --label local
python tools/check-browser.py --browser webkit --label local
```

The build records engine metadata, licenses, and artifact hashes in `dist/`.
The verification suite renders actual invoices, a three-page report, custom
fonts, and image assets; compares native and WebAssembly PDF/PNG bytes; checks
error recovery; and installs the packed tarball into a separate directory with
spaces in its path. CI exercises Node 22, 24, and 26 on Windows, Linux, and macOS.
Retained release evidence describes the verified fixtures and scope.
Browser CI uses the same packed artifact in Chrome, Firefox and Playwright WebKit,
including actual downloads, finalized previews, asset failures and recovery.
The font check reads PDFs from the isolated tarball installation, checks the
embedded TrueType programs against their source fonts, and compares two
independent text readers. CI also compares text and native/PDFium pixels with
the previous public npm release.

An intermittent process crash observed on Linux with Node 24.21.0 remains under
investigation in [issue #7](https://github.com/fullbleed-engine/fullbleed-node/issues/7).
Version 0.1.3 fixes worker shutdown timing, but does not establish that this crash
is resolved. Version 0.2.0 adds optional process fault containment; it does not
claim to fix the native crash. See the [runtime investigation and diagnostic](docs/runtime-diagnostics.md)
for the observed scope, retained results, and a synthetic reproducer.

## License and support

The adapter and Fullbleed engine are MIT licensed. Bundled fonts use SIL OFL 1.1.
The WASI shim is used under its MIT option. Complete notices ship with the package
in `dist/THIRD_PARTY_NOTICES.txt` and `assets/fonts/`.

Report reproducible integration bugs in [this repository's
issues](https://github.com/fullbleed-engine/fullbleed-node/issues). Include the
package and Node versions, platform, minimal synthetic inputs, and error code.
For engine behavior and general usage, use the
[Fullbleed discussion forum](https://github.com/fullbleed-engine/fullbleed-official/discussions).

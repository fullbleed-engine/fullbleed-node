# Generate PDFs in a browser

Printing one element with Vite or webpack? [Use `fullbleed/download`](download.md)
to include the assets automatically. Use the external worker below for
batch rendering or when your site disallows `blob:` workers.

For a plain HTML page, [try the PDF button](https://fullbleed-engine.github.io/fullbleed-node/button/).
[Download the ZIP](https://fullbleed-engine.github.io/fullbleed-node/button/fullbleed-button.zip)
and copy `fullbleed.js` beside your page. It contains the engine and fonts.
[Button API and hosting requirements](../examples/button)

```html
<article id="order"><h1>Order 1042</h1><p>Field journal · $18.00</p></article>
<button type="button" data-fullbleed="order">Download PDF</button>
<script defer src="./fullbleed.js"></script>
```

Use `data-fullbleed-style` to name a print stylesheet. The default includes
markup and inline styles. Keep private data outside the selected element.

Using html2pdf.js for a receipt or ticket? [Search both exports](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/)
and try the [example helper](../examples/html2pdf#settings) to translate paper
settings and margins into print CSS.

## Reuse the page’s styles

In the [receipt demo](https://fullbleed-engine.github.io/fullbleed-node/button/),
check **Use the page’s styles** and download the A5 receipt. Uncheck it to see
the separate print design. Try this on a page that loads the script above.

```html
<style>
  .ticket { --paper: #174f45; background: var(--paper); padding: 24px; color: white }
  .admit { display: flex; justify-content: space-between; border-top: 1px solid white }
</style>
<style id="paper" media="print">
  @page { size: A5; margin: 14mm }
  .ticket h2 { font-size: 22pt }
</style>
<article class="ticket" id="pass">
  <h2>Field Notes</h2>
  <div class="admit"><span>Open studio</span><strong>Seat 08</strong></div>
</article>
<button type="button" data-fullbleed="pass" data-fullbleed-copy-styles
        data-fullbleed-style="paper">Save ticket</button>
```

With the classic script, `Fullbleed.renderElement(element, { copyStyles: true })`
returns a PDF result. In [React](react.md), pass `copyStyles` to the button or
the hook. With a bundler, prepare the same input before rendering.

```js
import { createRenderer, prepareElement } from 'fullbleed/browser';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });
const job = prepareElement(document.querySelector('#pass'), {
  copyStyles: true,
  css: document.querySelector('#paper').textContent,
});
const { pdf } = await renderer.renderPdf(job);
```

`prepareElement` is synchronous. It returns `html`, `css` and any supplied
`assets`. You can inspect this input or pass it to `renderPdf` in Node.js.
The classic script exposes the same function as `Fullbleed.prepareElement`.
Only save or send a snapshot if its contents can be shared.

- **What carries over.** Fullbleed reads computed values on the mounted HTML
  elements at that moment. This includes rules from CSS modules, inherited
  colors and resolved variables. It copies text and background colors, font
  size, weight and style, line height, alignment, text transforms and decoration
  lines, vertical margins, padding, borders, radii, table border collapse and
  common display and flex settings. Identical sets share a generated class.
- **Print overrides.** The copied class rules come before your print CSS.
  An equally specific class rule later in the stylesheet wins. Existing inline
  styles still take precedence over ordinary rules. Use print CSS for `@page`,
  column widths, exact typography and page breaks.
- **What stays on screen.** The snapshot skips document stylesheets, custom
  property definitions, web fonts, background images, generated content,
  shadows, positioning and measured sizes. Authored inline styles remain.
  Fullbleed lays out text with the supplied or bundled fonts. A responsive
  design can produce different rules at different viewport sizes.
- **Choosing content.** Use a mounted element for style copying. For an inert
  `<template>`, use explicit print CSS. Controls are omitted unless you opt in to
  [print marked answers as text](download.md#save-a-filled-form). Both paths skip scripts,
  `hidden` and `data-fullbleed-skip`. Copy mode also skips subtrees with
  `display: none`, hidden or collapsed visibility, or `content-visibility: hidden`.
  Do not rely on visual hiding for privacy. Offscreen or transparent text can
  still print. A button checks the snapshot again before starting a download.
  If the theme changes during rendering, try again.

## Export a Chart.js dashboard

[Make a weekly report](https://fullbleed-engine.github.io/fullbleed-node/chartjs/) ·
[Download the starter](https://fullbleed-engine.github.io/fullbleed-node/chartjs/chartjs-starter.zip) ·
[Open the sample PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.25.0/bayline.pdf)

Paste seven days of counts into the editor and save a one-page PDF.
Try changing the start date to see the weekend totals move.

A canvas stores its drawing outside the HTML markup. Set `copyCanvas: true` on
a mounted report to include its charts. The surrounding headings, totals and
table cells remain text. The canvas itself becomes a PNG, including any axis
labels drawn on it. Put the values in HTML too when people need to search,
select or copy them.

For a Vite or webpack app, install `fullbleed` and `chart.js`. Add this report
to the page.

```html
<article id="summary">
  <h1>Returns by shop</h1>
  <canvas class="plot" width="480" height="200" aria-label="Returns by shop"></canvas>
  <p>North 12 · South 18</p>
</article>
<button id="save" type="button">Download report</button>
<output id="status" aria-live="polite"></output>
```

In the client module, draw the bars once and export the current report on click.

```js
import Chart from 'chart.js/auto';
import { downloadPdf } from 'fullbleed/download';

const report = document.querySelector('#summary');
new Chart(report.querySelector('canvas'), {
  type: 'bar',
  data: {
    labels: ['North', 'South'],
    datasets: [{ label: 'Returns', data: [12, 18], backgroundColor: '#146756' }],
  },
  options: { responsive: false, animation: false, devicePixelRatio: 2 },
});

const button = document.querySelector('#save');
const status = document.querySelector('#status');
button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Preparing PDF…';
  try {
    await downloadPdf(report, {
      fileName: 'returns.pdf',
      copyCanvas: true,
      css: '@page { size: A4; margin: 20mm } .plot { width: 100% }',
    });
    status.textContent = 'Download requested.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
```

For an existing chart, wait until the drawing settles. The example
[disables animation](https://www.chartjs.org/docs/latest/configuration/animations.html)
and uses [two backing pixels per CSS pixel on each axis](https://www.chartjs.org/docs/latest/configuration/device-pixel-ratio.html).
A download takes a second snapshot before saving. If the pixels changed,
pause updates and try again.

### Use the same option elsewhere

- **Plain HTML** — Add `data-fullbleed-copy-canvas` to a button that already
  has `data-fullbleed="summary"` with the npm classic script from 0.25.0 or later.
- **React** — Pass `copyCanvas` on `<PdfDownloadButton targetRef={reportRef} copyCanvas />`
  or to `usePdf(reportRef, { copyCanvas: true })`.
- **Angular** — Include `copyCanvas: true` in the `fullbleedOptions` input.
- **Preview or server handoff** — Use `prepareElement(report, { copyCanvas: true })`
  in a browser. Its HTML contains the actual chart data. Only share that HTML
  with a server allowed to receive the report.

### What gets copied

Canvas capture is off by default. It works with live elements. Templates have
no drawn pixels. The same hidden and skipped subtrees as in `copyStyles` are
excluded. Mark a chart `data-fullbleed-skip` to omit it. Keep private content
outside the report. Each chart keeps its ID, classes, label as image alt text,
original bitmap resolution and displayed width. Use its class in print CSS
to resize the image. A `canvas` selector will no longer match it.

Use a finished 2D drawing. The browser must allow
[PNG readback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toDataURL).
A cross-origin image without permission can prevent this. Fullbleed reports
`INVALID_INPUT` for unreadable or zero-sized canvases. The combined budget
is 8,388,608 backing pixels. Inline PNGs count toward the 4,000,000-byte
HTML and CSS limit. Reduce the chart resolution if either limit is reached.

## Hosting the button

For a smaller initial download, point the same button at the npm package's
classic script. Serve the package's `dist/` and `assets/` directories under
`/fullbleed/` over HTTPS or localhost and replace the script tag above.

```html
<script defer src="/fullbleed/dist/button.js"></script>
```

The script finds `dist/engine.wasm` and `assets/fonts/*.ttf` relative to
its own URL. A click starts a worker and fetches those five files. Every
render checks their byte lengths and SHA-256 hashes. Allow normal browser
caching for repeat downloads. Keep the package layout and license files.

A separate host must allow CORS for the script, engine and fonts. Use a
pinned package version, a SHA-384 `integrity` value, `crossorigin="anonymous"`
and `referrerpolicy="no-referrer"` for a third-party script. Use direct
URLs without redirects. The host sees file requests. Document markup, CSS
and PDF bytes stay in the browser. As with any script running on your page,
load it only from a source you trust.

If you use a content security policy, allow the script host in `script-src`,
WebAssembly compilation (`'wasm-unsafe-eval'`), `blob:` in `worker-src` and
the asset host in `connect-src`. Choose the [single-file ZIP](../examples/button)
to work offline. Include only one of the two scripts on a page.

## Using the npm package

The `fullbleed/browser` entry renders static HTML/CSS in a dedicated
Web Worker. It uses the same pinned engine and bundled fonts as the Node
entry in the same package. The result is a `Uint8Array`, suitable for a PDF
`Blob`, plus optional PNG previews. No PDF server or account is required.

Use [`defaultStyles: false`](default-styles.md) to pass your template's CSS
unchanged, including inherited fonts and cascade layers. The default remains
the package's Inter body style.

The [runnable browser starter](../examples/browser) includes editable templates,
previews, downloads, and production build settings.
The [React and TypeScript starter](../examples/react) adds form-driven automatic
previews and a reusable hook that cancels stale work and releases output URLs
when inputs change or the component unmounts.

## Using Vite

With Vite 7 or 8, [add the Fullbleed plugin and build an event ticket](vite.md).
The plugin serves the runtime in development and emits it into your production
build. Skip the manual copy below when using the plugin.

## Copy the runtime into your site

Install the package in your web project, then copy its browser files into the
directory your application serves as static files:

```sh
npm install --save-exact fullbleed
npx fullbleed-browser-assets public/fullbleed
```

The command verifies the installed files before writing the client, worker,
WebAssembly engine, fonts, build manifest and license notices. It replaces the
named runtime files in the output directory. Keep the complete directory when
deploying, and repeat the copy after upgrading the package. Node is needed for
this installation/build step, not by the deployed static site.

Serve the directory over HTTPS or localhost. The browser API needs Web Workers,
WebAssembly and Web Crypto. The asset URL must be on the same origin, end in `/`,
and contain no credentials, query or fragment. If your application uses a URL
prefix, include it: `/my-app/fullbleed/`.

## Render and download

In your application's browser code:

```js
import { createRenderer } from 'fullbleed/browser';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });

document.querySelector('#download').addEventListener('click', async () => {
  const result = await renderer.renderPdf({
    html: '<h1>Invoice NS-1042</h1><p>Consulting: USD 1,200.00</p>',
    css: '@page { size: A4; margin: 20mm } h1 { color: #175c52 }',
    maxPages: 20,
    previewDpi: 96,
  });
  const url = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'invoice.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
});
```

Add a `<button id="download">Download invoice</button>` to the page. Catch errors
in your application and show a useful status beside the button. Escape customer
and other data before inserting it into a template.

Without a bundler, import the copied module from `/fullbleed/client.js` in an
external JavaScript module loaded with `<script type="module" src="app.js">`.
Both entry points use the same built client. The copied worker contains its
runtime dependencies, so it does not need an import map or a CDN.

Creating the renderer does not start a worker or load its engine. Each call starts
a fresh worker, loads and verifies the engine/font bytes, and renders the
document off the page's JavaScript thread. Normal browser HTTP caching can reuse
the static files according to your server's headers. There is no persistent
renderer pool or offline-service-worker installation.

For documents sharing one template, use `renderer.renderPdfBatch()` with
string-valued `records`. It returns one combined PDF and a `records` array of
page ranges and selected-font character reports. Reflow is the default; choose
`layout: 'fixed'` to retain the compiled geometry and fonts. Up to 10,000 records
are accepted, and their keys and values share the 4,000,000-byte source budget.
See the [batch authoring guide](../README.md#generate-a-batch-from-one-template)
for HTML and component examples. Download `result.pdf` with the same Blob flow.

## Inputs, limits and errors

`renderer.renderPdf(options)` returns `{ pdf, previews, pages, missingGlyphs,
engineVersion }`. `pdf` and each preview are byte arrays backed by ordinary
`ArrayBuffer` objects. A preview can be displayed with an `image/png` Blob URL;
release those URLs when replacing a preview or unmounting the component.

Options are `html`, `css`, `defaultStyles`, `fonts`, `assets`, `previewDpi`, `timeoutMs`, `maxPages`,
`allowMissingGlyphs` and `signal`. They follow the [Node input rules](../README.md#api):
4,000,000 UTF-8 bytes of HTML/CSS, 64 MiB of supplied fonts/assets, previews at
36–300 DPI or disabled, a default 30-second deadline and 1,000-page limit.
The browser entry rejects Node's `isolation` option. Browser TypeScript declarations
use DOM types and require TypeScript 5.7 or newer; no Node types are needed.

```js
import { FullbleedError } from 'fullbleed/browser';

const controller = new AbortController();
// Connect a Cancel button to controller.abort().
try {
  const result = await renderer.renderPdf({
    html: '<h1>Monthly report</h1>',
    signal: controller.signal,
    timeoutMs: 10_000,
    maxPages: 20,
  });
} catch (error) {
  if (error instanceof FullbleedError) console.error(error.code, error.message);
  else throw error;
}
```

The deadline includes worker startup and runtime-file loading. Success, errors,
timeouts and aborts call the browser's `Worker.terminate()` API before the promise
settles. Unlike Node workers, browser workers expose no thread-exit promise; the
browser controls reclamation. A failed call returns no partial PDF, and a later
call starts a new worker. Bound concurrent calls for the target devices: each
WebAssembly instance has a 512 MiB ceiling, and previews need additional memory.

`FullbleedError.code` includes `INVALID_INPUT`, `UNSUPPORTED_BROWSER`,
`VERSION_MISMATCH`, `WORKER_FAILED`, `ENGINE_LOAD_FAILED`, `MISSING_GLYPHS`,
`INVALID_BINDINGS`, `PAGE_LIMIT`, `TIMEOUT`, `ABORTED`, `ENGINE_LIMIT`, `RENDER_FAILED` and
`PREVIEW_FAILED`. Version mismatch means the installed client and hosted worker
must be deployed together. Engine-load errors can indicate missing or changed
files, blocked requests or a content security policy that prevents WebAssembly.

## Hosting and document scope

For the tested static fixture, this content security policy allows the external
JavaScript modules, same-origin worker/runtime files and Blob previews:

```text
default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'
```

Adapt it to the rest of your application and apply an appropriate policy to the
worker response too. The
[WebAssembly CSP permission](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src#unsafe_webassembly_execution)
is narrower than enabling JavaScript `eval`.

The SDK sends document inputs to the same-origin worker by `postMessage`; it
does not upload them to a rendering service. The worker fetches the shipped
engine and font assets, with credentials omitted, then uses an in-memory
filesystem. Supply document images and extra fonts as byte arrays through
`assets` and `fonts`. URLs in document HTML/CSS are not browser network requests,
and document scripts are not executed.

Use the [supported print CSS](https://docs.fullbleed.dev/css-coverage/), not an
arbitrary application DOM or live-page screenshot. This entry covers ordinary
PDF generation and previews; it does not expose PDF/A, PDF/UA, PDF/X or VDP.

## Verification

`tools/check-browser.py` exercises the copied files from an isolated installation
of the npm tarball. Chrome, Firefox and Playwright WebKit render an invoice,
three-page report, a custom font/SVG fixture and static document content. The
PDF and PNG bytes are compared to the installed Node package; an independent
PDF reader checks each page's text. The suite also checks buffer snapshots,
structured errors, cancellation during worker construction and asset fetching,
timeouts, mismatched workers, corrupted/missing engine files and recovery.

The page's WebAssembly entry points are disabled during the check to establish
that rendering occurs in the worker. Network observations cover same-origin GETs
without document uploads in those fixtures. Termination instrumentation observes
calls to the browser API, not OS thread-exit events. Playwright WebKit testing is
not a branded Safari certification. Retain the final version-specific results
with each release; do not infer compatibility with untested devices or policies.

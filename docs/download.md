# Download a receipt as a PDF

Pick an element, give the file a name, and call `downloadPdf`. Fullbleed lays
out the text again at paper width. Readers can select an order number or
search for a product name. The document stays in the browser.

[Make a project estimate](https://fullbleed-engine.github.io/fullbleed-node/estimate/) ·
[Download its Vite source](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.22.0/estimate-starter.zip) ·
[Open the sample PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.22.0/estimate.pdf)

The [estimate maker](../examples/estimate/) fills a template with text,
shows a PNG preview of the actual page, cancels work after edits and saves
the PDF. Edit `estimate.css` to restyle the printed sheet independently
of the editor.

## Try it in two files

In an empty folder with Node.js 22.12+ or 24, run these commands.

```sh
npm init -y
npm install fullbleed
npm install -D vite@8
```

Save `index.html`.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Order 1042</title>
<style>
  body { margin: 2rem; font: 16px/1.45 sans-serif; color: #153733 }
  article { max-width: 28rem; padding: 1rem; border-top: 5px solid #127664 }
  h1 { font-size: 24px; margin: 0 }
  .paid { background: #dcf6ec; color: #135342; padding: 10px; font-weight: bold }
  button { background: #153733; color: white; padding: 12px; border: none }
</style>

<article id="receipt">
  <h1>Order 1042</h1>
  <p>Field journal · 1 × $18.00</p>
  <p class="paid">Paid in full · $18.00</p>
  <p data-fullbleed-skip>Internal note</p>
</article>
<button id="save" type="button">Download PDF</button>
<output id="status" aria-live="polite"></output>
<footer><a id="licenses">Open source notices</a></footer>
<script type="module" src="./main.js"></script>
</html>
```

Save `main.js`.

```js
import { downloadPdf, getNoticesUrl } from 'fullbleed/download';

const button = document.querySelector('#save');
const receipt = document.querySelector('#receipt');
const status = document.querySelector('#status');
document.querySelector('#licenses').href = getNoticesUrl();

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Preparing PDF…';
  try {
    await downloadPdf(receipt, {
      fileName: 'order.pdf',
      copyStyles: true,
      css: '@page { size: A5; margin: 15mm } #receipt { padding: 0 }',
    });
    status.textContent = 'Download requested.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
```

Run `npx vite`, open the local URL and select **Download PDF**. Open
`order.pdf` and search for “Field journal”. The internal note stays on
screen. Use `npx vite build` to create a deployable `dist/` directory.

## Charts and canvases

Add `copyCanvas: true` to `downloadPdf` or `renderElement` to include finished
canvas drawings as PNGs. Chart labels drawn on a canvas become pixels. Keep
important numbers in HTML alongside the chart for selectable text.

[Print a Chart.js dashboard and handle live updates](browser.md#export-a-chartjs-dashboard)

## What prints

- Start with a mounted HTML element, such as an article or table.
  Write form values as text in the receipt. Form controls, scripts, stylesheets,
  `hidden` and `data-fullbleed-skip` subtrees are omitted. Keep sensitive
  content outside the printable element.
- The default uses the element markup, inline styles, bundled fonts and your
  `css` string. Use this mode with a `<template>` or for a consistent paper
  design across screen sizes. Use `@page` for paper size and margins.
- `copyStyles: true` adds [selected computed styles](browser.md#reuse-the-pages-styles)
  such as colors, borders, padding and text sizes. Print CSS comes after the
  generated classes. Selector specificity still applies. Use a more specific
  selector like `#receipt` to change the copied padding. Browser font files,
  shadows, absolute positions and measured widths are outside this snapshot.
- Supply inline pictures or pass `assets: { 'logo.svg': bytes }` for
  `<img src="assets/logo.svg">`. The engine does not fetch web images.
  For untrusted text, set `textContent` on an element you control.
- If the printable markup, print CSS or filename changes during rendering,
  `downloadPdf` rejects with `DOCUMENT_CHANGED` before requesting the download.
  Keep asset bytes fixed during the job. To cancel, pass an `AbortController`'s
  `signal`. Cancellation rejects with `ABORTED`.

## Get bytes or a preview

```js
import { renderElement, renderPdf } from 'fullbleed/download';

const { pdf, pages, previews } = await renderElement(document.querySelector('#receipt'), {
  previewDpi: 96,
  css: '@page { size: A5; margin: 15mm } .paid { font-weight: bold }',
});
const thumbnail = new Blob([previews[0]], { type: 'image/png' });
const separate = await renderPdf({ html: '<h1>Order 1042</h1>' });
```

All three calls return a promise for the [browser result](../src/browser.d.ts),
including PDF bytes, a page count and optional PNG bytes. `downloadPdf` also
requests a browser download (default `document.pdf`). The user controls
where files go. Use `previewDpi` from 36 to 300 for previews, or omit it to
skip rasterization. Use `renderPdf` for a trusted HTML string.

## Ship it

The installed-package tests exercise Vite 7 and 8 in normal development
and production builds, and webpack 5 in production, under a subpath.
Use the default development environment with the Vite dev server.
Importing the module during server rendering is safe. Call the rendering
functions in the browser over HTTPS or localhost.

Deploy the complete build, including the emitted notices. The first render
loads the WebAssembly engine and four font files. The worker checks their
lengths and hashes before use. Host them with the app and allow the worker
to fetch the files. Sites with a Content Security Policy must allow `blob:`
in `worker-src`, WebAssembly compilation and connections to the asset host.
Use [the Vite plugin](vite.md) or [the external worker](browser.md) for a
separate worker file, explicit hosting or batch jobs. For plain HTML without
a bundler, use the [script button](browser.md).

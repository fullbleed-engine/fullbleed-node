# Add a PDF download button to an HTML page

[Try the receipt](https://fullbleed-engine.github.io/fullbleed-node/button/) ·
[Download the ZIP](https://fullbleed-engine.github.io/fullbleed-node/button/fullbleed-button.zip) ·
[Checksums and versions](https://fullbleed-engine.github.io/fullbleed-node/button/checksums.json)

Extract the ZIP and open `minimal.html`. Click **Download PDF** and search for
“Field journal” in the result. Open `index.html` to see what happens when you
change the quantity or print styles. Both examples work with local files.

For an online page, the npm package also includes a [smaller script](../../docs/browser.md#hosting-the-button)
that loads the engine and fonts on demand. It uses the same button attributes
and JavaScript API. The steps below use the offline ZIP.

## Print an article, div or template

Copy `fullbleed.js` next to your page. The single script includes the Wasm
engine, four font faces and license notices. It is about 9.6 MB before
compression. No build tools, account or PDF server are needed.

```html
<article id="order">
  <h1>Order 1042</h1>
  <p>Field journal · $18.00</p>
  <p data-fullbleed-skip>Internal note</p>
</article>

<style id="paper" media="print">
  @page { size: A5; margin: 14mm; }
  h1 { font: 28pt "DM Serif Display"; color: #183933; }
</style>
<button type="button" data-fullbleed="order"
        data-fullbleed-style="paper" data-fullbleed-file="receipt.pdf">
  Download PDF
</button>
<script defer src="./fullbleed.js"></script>
```

Use unique IDs without a `#` in the button attributes. Only `data-fullbleed`
is required. The default filename is `document.pdf`. Load the script once.
It handles clicks on buttons added later too. The status message after each
button has `role="status"` and can be styled with `[data-fullbleed-status]`.
The button checks the markup, print CSS and filename again before saving.
If they changed during rendering, click again to get a fresh PDF.

### Print with the page’s existing styles

Check **Use the page’s styles** on the receipt. To do this on your own page,
add `data-fullbleed-copy-styles` to the button. Keep `data-fullbleed-style`
for paper size, margins and overrides. For JavaScript, use
`Fullbleed.renderElement(element, { copyStyles: true })`. To inspect or reuse
the HTML and CSS, call `Fullbleed.prepareElement(element, { copyStyles: true })`.

The opt-in mode reads selected computed colors, type sizes, spacing, borders
and flex alignment from a mounted element. The text reflows for print.
[Included styles and limitations](../../docs/browser.md#reuse-the-pages-styles)

### Choose what goes into the PDF

- The renderer receives the element's HTML, including its classes and inline
  styles. A `<template>` supplies its contents. Use a template for a separate
  print design. Include values as text, like the [receipt](index.html).
- `data-fullbleed-style` selects one `<style>` by ID. `media="print"` keeps
  those rules off the screen. Stylesheets elsewhere on the page, computed
  layout, JavaScript and shadow trees are outside the export. Fullbleed
  applies its own [print layout and CSS support](https://docs.fullbleed.dev/css-coverage/).
- **Screen CSS can hide text that still prints.** Remove sensitive content
  from the document or mark it `data-fullbleed-skip`. Hidden attributes,
  buttons, inputs, selects, textareas, scripts, iframes and videos
  are omitted. Keep private data out of HTML sent to a visitor.
- Canvases are skipped by default. With the npm classic script from
  version 0.25.0 or later, set `data-fullbleed-copy-canvas` on the button
  to include [finished charts](../../docs/browser.md#export-a-chartjs-dashboard).
  For a script built from this source, use the same attribute.
- Use inline SVG or embedded PNG or JPEG images. The renderer makes no web
  requests for images or fonts. Page scripts and the browser can still load
  resources referenced by a live page. Use templates you trust.
- Each click uses a new disposable worker with a 40-page limit and a
  30-second timeout. The PDF is assembled in memory.

## Use the JavaScript API

Use `renderElement` for a selected element or `renderPdf` for an HTML string.
Both return a promise. The result contains `pdf` (a `Uint8Array`), `pages`,
`previews`, `missingGlyphs` and `engineVersion`. Run this after the script
has loaded, for example from a separate deferred script.

```js
async function makeReceipt() {
  const result = await Fullbleed.renderElement(document.getElementById('order'), {
    css: document.getElementById('paper').textContent,
    maxPages: 2,
    previewDpi: 72
  });
  Fullbleed.download(result, 'receipt.pdf');
}
```

```js
const { pdf } = await Fullbleed.renderPdf({
  html: '<h1>Order 1042</h1>',
  css: '@page { size: Letter; }',
  maxPages: 2
});
const blob = new Blob([pdf], { type: 'application/pdf' });
```

The API accepts `signal` for cancellation, `timeoutMs` and the
[standard browser options](../../docs/browser.md). For an image named
`assets/mark.png` supply `assets: { 'mark.png': bytes }` using a `Uint8Array`.
Use `error instanceof Fullbleed.FullbleedError` and `error.code` to handle
errors such as `ABORTED`, `PAGE_LIMIT` or `MISSING_GLYPHS`. The API's
page limit defaults to 1,000. Set a lower limit for your application.

## Hosting

Serve your copy over HTTPS or localhost with compression and caching. Pin the
file you reviewed. Check its SHA-256 against `checksums.json`. The manifest
also includes a SHA-384 value for the script's `integrity` attribute. Keep
the embedded notices when redistributing. Avoid including this file on
pages without a PDF feature.

The script needs Web Crypto, WebAssembly and workers. If your site uses a
Content Security Policy, review `script-src 'self' 'wasm-unsafe-eval'` and
`worker-src blob:`. Allow the specific print stylesheet with a nonce or
hash. The [hosted example](index.html) uses a hash and `connect-src 'none'`.
For a same-origin worker file, separately cached assets or batch rendering,
use [the browser module](../../docs/browser.md) instead.

## Build and verify from source

From the repository root, with Node 22+, Python 3.12 and Chrome installed,
use an isolated Python environment and run the following commands. The build
checks the npm archive, engine baseline, font hashes and license files before
bundling. It writes into a fresh `examples/markdown/output/site/button/`.

```sh
npm ci --ignore-scripts
python examples/markdown/prepare.py
python examples/button/prepare.py
python -m pip install -r tools/browser-requirements.txt
python -m playwright install firefox webkit
python examples/button/check_button.py --browser chrome
python examples/button/check_button.py --browser firefox
python examples/button/check_button.py --browser webkit
```

The checks exercise hosted and extracted files, inspect PDF text and page
sizes, block web access for local previews and test recovery after failures.
Chrome also compares the edited receipt with the pinned Node package.
The PDFs, screenshots and reports go in `examples/markdown/output/checks/button/`.

# Add a PDF download button

Extract this folder. Open `minimal.html` to try the smallest example, or
`index.html` to edit the quantity and download a styled A5 receipt. Open
the PDF in a reader and search for "Field journal". Check **Use the page’s
styles** to try printing with the colors, spacing and type sizes on screen.

## Use on your site

1. Copy `fullbleed.js` beside your HTML. It includes the engine, fonts and
   license notices. Keep the notices when distributing it.
2. Give a static article, div or template a unique ID. Add a button and load
   the script once. Copy the example in `minimal.html` to start.
3. For a print design, put CSS in a `<style id="paper" media="print">`
   element. Add `data-fullbleed-style="paper"` and optionally
   `data-fullbleed-file="receipt.pdf"` to the button. See `index.html`.
4. Serve over HTTPS or localhost. If local file access is restricted, try
   `python -m http.server 8000 --bind 127.0.0.1` in the extracted folder,
   then visit http://127.0.0.1:8000/.

The script reads the selected markup at click time. For a mounted article
or div, add `data-fullbleed-copy-styles` to the button to include selected
computed styles. Text reflows for the paper size. Provide fonts and images
separately. Templates use explicit print CSS. Use `data-fullbleed-skip` to remove private or screen-only content.
Do not rely on screen CSS to hide private text. Use inline SVG or embedded
pictures. The renderer makes no image requests. The button allows 40 pages.

The script uses a Blob worker and WebAssembly. Sites with a content security
policy must allow the script, the worker and WebAssembly compilation. See
the [source and API guide](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/button)
for details and the standard same-origin worker alternative.

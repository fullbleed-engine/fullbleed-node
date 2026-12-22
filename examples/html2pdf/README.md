# Searchable PDFs from an HTML element

[Search both workshop passes](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/) ·
[Edit the pass](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/workshop.html) ·
[Download the offline starter](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/searchable-pdf.zip)

Open the two PDFs and try to select the booking code `INK-2048` in each.
The [html2pdf.js PDF](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/html2pdf.pdf)
contains one image per page. In the
[Fullbleed PDF](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/fullbleed.pdf)
you can search for that code on both pages. Some PDF readers also recognize
words in images using OCR.

## Change an existing export

Unzip the starter and open `workshop.html`. Change the booking, click
**Download PDF** and search for the new code. The example runs from disk.

To adapt a page that uses `html2pdf().set(options).from(element).save()`,
copy `fullbleed.js` and `searchable-pdf.js` beside your page. Keep `NOTICES.txt`
with them when distributing. Load the scripts in this order.

```html
<script defer src="./fullbleed.js"></script>
<script defer src="./searchable-pdf.js"></script>
<script defer src="./export.js"></script>
```

In `export.js`, point the handler at your download button and article.
The helper takes three arguments, the mounted HTML element, the settings
you want to keep and any Fullbleed print overrides.

```js
document.querySelector('#download').addEventListener('click', async () => {
  const element = document.getElementById('pass');
  const options = {
    filename: 'workshop.pdf',
    margin: [12, 12],
    jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' },
  };
  await SearchablePdf.save(element, options, {
    css: '.next { break-before: page }',
  });
});
```

Use `await SearchablePdf.render(element, options, print)` for the same
result without a download. `result.pdf` contains the bytes and `result.pages`
the page count. See [workshop.js](workshop.js) for error handling.
`SearchablePdf` belongs to this example. The underlying
[Fullbleed browser API](../../docs/browser.md) works independently.

## Settings

| Input | What the helper accepts |
| --- | --- |
| `filename` | A simple PDF filename. The default is `document.pdf`. |
| `jsPDF.format` | A4 (default), A5, letter or legal |
| `jsPDF.orientation` | `portrait` (default), `landscape`, `p` or `l` |
| `jsPDF.unit` | `mm` (default), `cm`, `in` or `pt` |
| `margin` | One number, `[vertical, horizontal]` or `[top, left, bottom, right]` in the selected unit. Defaults to zero. |

`SearchablePdf.pageCss(options)` returns the generated `@page` rule. Watch the
[left and right positions in html2pdf.js](https://github.com/eKoopmans/html2pdf.js#options).
With points, `[17, 31, 71, 100]` becomes `margin: 17pt 100pt 71pt 31pt` in CSS.

- Remove settings for canvas capture, image encoding and jsPDF compression.
  The helper rejects unknown keys. It only implements the options above.
- A `.html2pdf__page-break` element adds a break after itself. Translate
  `pagebreak` selectors into print CSS such as `.next { break-before: page }`.
  Review the final pagination, especially near page boundaries.
- The optional third argument accepts `css`, `copyStyles` (default `true`),
  `assets`, `fonts`, `previewDpi`, `signal` and `maxPages`. Pass `copyStyles: false`
  with a complete print stylesheet for consistent styling across screen sizes.
- [Selected computed styles](../../docs/browser.md#reuse-the-pages-styles)
  carry over. Text reflows in the available fonts. Use inline pictures or
  supply assets. Copy form values into text, leave private data outside the
  element, and mark controls or other omissions with `data-fullbleed-skip`.
  Canvas drawings, live controls and generated content need a printable
  equivalent. Keep a screenshot workflow when the screen itself is the output.

## Reproduce the comparison

Both exports use the same `#pass` markup in one offline Chrome session,
A5 landscape and 12 mm margins. [prepare.py](prepare.py) checks the npm
archive digest for html2pdf.js 0.14.0, sets html2canvas scale 2 and uses
`outputPdf('blob')`. The Fullbleed export uses the button build, copied
styles and an explicit page break. The reference library runs only at
build time. The downloadable starter includes the engine, fonts and notices.

From the repository root with Node 22, Chrome and a Python virtual environment:

```sh
npm ci --ignore-scripts
python -m pip install -r tools/browser-requirements.txt
python -m playwright install firefox webkit
python examples/markdown/prepare.py
python examples/button/prepare.py
python examples/html2pdf/prepare.py
python examples/html2pdf/verify.py
python examples/markdown/serve.py
```

Open [the local comparison](http://127.0.0.1:8000/html2pdf/).
PDFium renders both files and records each text character's position.
pypdf independently checks the page count and extracted text. The search
uses those [saved coordinates](https://fullbleed-engine.github.io/fullbleed-node/html2pdf/results.json)
and matches within lines. These results describe this fixture. Different
fonts, layouts and reader settings can change what you see.

The verifier downloads both PDFs in Chrome, Firefox and WebKit, rebuilds
the search data from the files, runs the displayed snippet, edits a hosted
pass and opens the downloaded project with web requests blocked. Its PDF,
screenshot and JSON evidence goes to `examples/markdown/output/checks/html2pdf/`.

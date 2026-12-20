# Tailwind HTML to PDF

[Open the editor](https://fullbleed-engine.github.io/fullbleed-node/tailwind/) ·
[Use Tailwind in your app](../../docs/tailwind.md) ·
[Edit a React certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/)

Try changing the background color in the [event pass](pass.html).
Use the menu to switch to the [packing slip](slip.html) or paste a document
under **Your HTML**. The editor keeps those three drafts separately in memory.
**Open file** reads a local UTF-8 file into **Your HTML**. Save your edits
before replacing a draft or leaving the page.

Choose **Download PDF** for the print and **Save source** to keep the markup
as `document.txt`. The text extension lets you inspect it without opening it
as a web page. To make a PDF from that file, run the following command with
Node.js 22 or later in a folder without an existing `document.pdf`.

```sh
npx fullbleed@0.15.0 render document.txt --tailwind -o document.pdf
```

## Rendering and limits

Use trusted static HTML and class names. The browser loads the compiler,
engine and fonts from this site. The HTML stays in a text area and passes
to a disposable compiler worker. The Fullbleed browser SDK lays out the
result in a separate worker. The preview shows the page PNGs returned
alongside the PDF. An edit cancels outstanding work and clears the download.

- Use up to 128 KiB and 10 pages here. For larger jobs, try the [CLI](../../docs/cli.md).
- Use plain utilities and `print:` variants. Add inline CSS for page rules.
  Responsive variants, remote resources, JavaScript, plugins and site themes
  are outside this example. Check the PDF before printing.
- The compiler has a 15-second deadline. The renderer has its own timeout.
  These limits do not make arbitrary templates safe to process.

## Run the checks locally

Use Python 3.11 or later, Node.js 22 or later and Chrome. Run from the repository root
with a fresh `examples/markdown/output/site` directory.

```sh
python -m pip install --only-binary=:all: -r tools/browser-requirements.txt
python -m playwright install firefox webkit
python examples/markdown/prepare.py
python examples/tailwind/build.py
python examples/tailwind/verify.py
python examples/markdown/serve.py
```

Visit `http://127.0.0.1:8000/tailwind/`. Both build steps fetch checksum-pinned
npm archives. The editor uses its own 0.15.0 assets so the Markdown editor can
keep its existing version. The tests check PDF contents, selected colors,
page navigation, cancellation, file handling, failure recovery and network
requests. They compare the PDF bytes with the result of running the published
CLI on each downloaded source. The PDFs, rendered pages, screenshots and
reports go to `examples/markdown/output/checks/tailwind/`.

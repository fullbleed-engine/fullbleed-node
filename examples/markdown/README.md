# Markdown to PDF in the browser

Open a Markdown file, edit its print styles, and export a real PDF or a Node.js
project. The browser loads the static app, fonts, and prebuilt engine from the
same host. Documents and attachments are processed in workers on your device.
This example uses Fullbleed 0.9.6 (engine 2.5.51) and markdown-it 15.1.0.

## Run locally

From this folder with Python 3.11 or later, assemble the static files and serve
the output over loopback.

```sh
python prepare.py
python -m http.server --bind 127.0.0.1 --directory output/site 8000
```

Open [localhost](http://127.0.0.1:8000/). The assembler fetches two pinned npm
archives, checks their hashes, and copies only the necessary browser files,
licenses, and notices. To assemble another copy, use
`python prepare.py --out output/another-site` with an empty destination.
Deploy only the resulting static directory. A host needs HTTPS or localhost,
JavaScript module MIME types for .js and .mjs, and same-origin worker assets.

## How it works

- [document.mjs](document.mjs) supplies the same Markdown conversion for the
  [parser worker](parse.js) and the [Node.js script](render.mjs). It escapes
  raw HTML and prints the text of links. Only selected local images with
  matching filenames go into the PDF. Other images become labels.
- [print.js](print.js) supplies three print designs and user CSS overrides.
  Imported body fonts receive a stable filename inside the project.
- [app.js](app.js) renders the latest revision with `fullbleed/browser`,
  invalidates old downloads immediately on changes, and displays PNGs rendered
  from the finalized PDF. It discards results from cancelled or superseded jobs.
- **Export project** downloads a ZIP with your source, final CSS, referenced
  pictures, selected font, and runnable code. Follow [START.md](START.md) in
  the extracted project with Node.js 22 or later. The ZIP helper comes from
  [Fullbleed's playground](https://github.com/fullbleed-engine/docs/blob/559e423bfd42dd205807e7feec881cc86f4e6a6c/docs/assets/playground/zip-store.js).

The editor supports 20 pages, 200 KiB of Markdown, 32 KiB of custom CSS, up to
12 images, and 20 MiB of local assets in total. Use trusted images and fonts.
Review text, line breaks, and page boundaries before sharing a PDF.

## Verify

With Chrome, Node.js 22 or newer, and the Python packages from
[the browser checks](../../tools/browser-requirements.txt), run
`python check.py` after assembling the site. Use `--site` for another build,
`--out` for a new evidence folder, or `--url` to test a published copy at its
HTTPS directory URL. Tests use synthetic documents. They check browser requests,
PDF text and dimensions, local assets, mobile layout, and PDF bytes after
running two exported projects using checksum-pinned packages.

The [Pages workflow](../../.github/workflows/markdown-pages.yml) publishes only
when manually requested from main after the browser and project checks pass.

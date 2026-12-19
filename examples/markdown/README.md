# Markdown to PDF in the browser

Open a Markdown file, edit its print styles, and export a PDF or a Node.js
project. [Try a printable field guide from GitHub](https://fullbleed-engine.github.io/fullbleed-node/#github=fullbleed-engine/fullbleed-node/blob/main/pdf/examples/notes.md&theme=studio&paper=Letter). The browser loads the static app, fonts, and prebuilt engine from the
same host. Documents and attachments are processed in workers on your device.
This example uses Fullbleed 0.12.1 (engine 2.5.51) and markdown-it 15.1.0.

## Add a Print PDF badge to a public GitHub project

1. Visit [the editor](https://fullbleed-engine.github.io/fullbleed-node/) and choose **From GitHub**.
2. Enter `owner/repo` for its top-level `README.md` or paste a public GitHub link
   to a `.md` or `.markdown` file. Select **Open file**.
3. Pick a design, paper size and an optional section. A section includes its
   subheadings. The first 500 headings outside code, quotes and lists are
   available. A long manual can have a separate print link for each chapter.
4. Use **Copy print link** to share a link or **Copy README badge** to put
   a button in your Markdown. Readers confirm the file before fetching it.

The link opens the original file with those options. It excludes your local
edits, custom CSS, pictures and fonts. To share the edited version, send the
PDF or export the project. A branch follows updates, so changing a heading
can break a section link. Start from a file URL with a commit hash to pin it.

GitHub imports request only the selected file from `raw.githubusercontent.com`
without a sign-in, cookies or a referrer. Private files, links with query
parameters and redirects are unsupported. For a private project, use **Open .md**.
The importer treats raw HTML as text. GitHub pictures stay as labels unless
you attach matching local files. Only the selected excerpt goes into an
exported section project. Reference definitions outside it are excluded.

## Run locally

From this folder with Python 3.11 or later, assemble the static files and serve
the output over loopback.

```sh
python prepare.py
python serve.py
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
- [github.mjs](github.mjs) handles public links and bounded reads.
  [outline.mjs](outline.mjs) uses parser positions for section boundaries.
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

Run `node --test github.test.mjs` for link parsing and streamed response limits.
With Chrome, Node.js 22 or newer, and the Python packages from
[the browser checks](../../tools/browser-requirements.txt), run
`python check.py` after assembling the site. Use `--site` for another build,
`--out` for a new evidence folder, or `--url` to test a published copy at its
HTTPS directory URL. Tests use synthetic documents. They check browser requests,
PDF text and dimensions, local assets, mobile layout, and PDF bytes after
running three exported projects using checksum-pinned packages. The public
file is simulated in this test, including a nested heading and a remote image.

The [Pages workflow](../../.github/workflows/markdown-pages.yml) publishes only
when manually requested from main after the browser and project checks pass.

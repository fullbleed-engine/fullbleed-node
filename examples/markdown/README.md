# Markdown to PDF in the browser

Open a Markdown file, edit its print styles, and export a PDF or a Node.js
project. [Try a printable field guide from GitHub](https://fullbleed-engine.github.io/fullbleed-node/#github=fullbleed-engine/fullbleed-node/blob/main/pdf/examples/notes.md&theme=studio&paper=Letter). The browser loads the static app, fonts, and prebuilt engine from the
same host. Documents and attachments are processed in workers on your device.
This example uses Fullbleed 0.12.1 (engine 2.5.51) and markdown-it 15.1.0.

## Print equations from Markdown

[Try the pendulum experiment](https://fullbleed-engine.github.io/fullbleed-node/#math).
Select **TeX math** for your own file. Use `$...$` in a sentence, `$$...$$`
on a separate line, or a fenced block marked `math`. Keep examples of source
code in backticks. Escape a literal dollar sign as `\$`.

```markdown
A pendulum of length $L$ has period $T$.

$$
T = 2\pi \sqrt{\frac{L}{g}}
$$
```

**Export project** saves editable Markdown and the same MathJax converter
used by the browser. With Node.js 22 or later, run `npm install --ignore-scripts`
in the extracted folder, then `npm run render`. Change `L` to `2L` in the
fraction in `document.md` and run the second command again.

The editor loads the [converter](math/math.mjs) on demand. It supports a
subset of TeX and AMS commands with the bundled TeX glyphs. Equations
print as vector outlines. Describe important results in the surrounding
text for readers who need a text alternative. Split long expressions into
blocks. Limit a file to 80 equations and each expression to 1,024 characters.
The editor stops on unsupported commands and limits oversized geometry.
This option is specific to the editor and the project it exports.

## Print Mermaid diagrams

[Open the dispatch guide](https://fullbleed-engine.github.io/fullbleed-node/#mermaid)
and change `Pack` to `Ship`. To use your own Markdown, open it and check
**Mermaid diagrams** below the editor. Label each code block `mermaid`.

```mermaid
flowchart LR
    A[New order] --> B{In stock?}
    B -->|Yes| C[Pack]
    B -->|No| D[Hold]
```

**Download PDF** saves the rendered pages. **Export project** includes the
diagram converter and a lockfile when the setting is on. In the extracted
folder, run `npm ci --ignore-scripts` with Node.js 22 or later, edit
`document.md`, then run `npm run render` to build `document.pdf` locally.
To print the code, turn off the setting or set `"diagrams": false` in `assets.json`.

The worker loads [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid)
on demand. It supports a subset of flowchart, sequence, state, class and
entity relationship syntax. Use short labels and check the result against the
source. Complex syntax may be skipped or drawn differently. Describe the
diagram in the surrounding text for readers who cannot see it. Omit styling,
configuration and click actions. Limit each file to six diagrams and each
diagram to 80 lines and 8,192 characters. Split wide or tall diagrams.
The standard Fullbleed Markdown command still prints fenced code as text.

## Add a Print PDF badge to a public GitHub project

1. Visit [the editor](https://fullbleed-engine.github.io/fullbleed-node/) and choose **From GitHub**.
2. Enter `owner/repo` for its top-level `README.md` or paste a public GitHub link
   to a `.md` or `.markdown` file. Select **Open file**.
3. Pick a design, paper size and an optional section. Turn on **Mermaid diagrams**
   or **TeX math** to include those settings in the link. A section includes its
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

To include Mermaid and TeX math as on the public site, use a fresh
checkout. Node.js 22 or newer provides npm. The first command
installs esbuild from the repository root.

```sh
npm ci --prefix ../.. --ignore-scripts
npm ci --prefix diagrams --ignore-scripts
npm ci --prefix math --ignore-scripts
node --test github.test.mjs diagrams/diagrams.test.mjs math/math.test.mjs
python prepare.py --diagrams --math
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
running three exported projects using checksum-pinned packages. When enabled,
the checks also compare the browser and Node PDFs before and after editing
an equation or diagram. They check that plain Markdown loads neither
optional converter. The public
file is simulated in this test, including a nested heading and a remote image.

The [Pages workflow](../../.github/workflows/markdown-pages.yml) publishes only
when manually requested from main after the browser and project checks pass.

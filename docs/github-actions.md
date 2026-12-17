# Turn a Markdown or HTML file into a downloadable PDF

Commit a document to your repository, then add this file as `.github/workflows/print.yml`.
Replace `guide.md` with the path to your document. You can also copy the
[sample field notes](../pdf/examples/notes.md) into `guide.md`.

```yaml
name: Print the guide
on: [workflow_dispatch, pull_request]
permissions:
  contents: read
jobs:
  print:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: fullbleed-engine/fullbleed-node/pdf@e9e53c72bda87838175566a3fcf2ba62bce87dc0
        id: print
        with:
          source: guide.md
          output: build/guide.pdf
          artifact: guide
```

Open **Actions → Print the guide**, select a run, then download **guide** under
**Artifacts**. The ZIP contains `guide.pdf`. Anyone with permission to download
that run’s artifacts can read the PDF. Set `artifact: ''` to skip the upload.
For multiple PDFs, use different output paths and artifact names.

## Print an existing HTML design

Keep the checkout step and replace the print step with the following. The
[Northstar HTML](../examples/invoice.html) and [CSS](../examples/invoice.css)
are a complete example.

```yaml
      - uses: fullbleed-engine/fullbleed-node/pdf@e9e53c72bda87838175566a3fcf2ba62bce87dc0
        with:
          source: examples/invoice.html
          css: examples/invoice.css
          output: build/northstar.pdf
          artifact: northstar
          max-pages: 1
```

## Choose the layout and assets

| Input | Behavior |
| --- | --- |
| `source` | Required UTF-8 `.md`, `.markdown`, `.html` or `.htm` file. |
| `paper` | `A4` by default, or `Letter`. An authored `@page` can override this. |
| `theme` | Markdown uses `field`, `studio` or `ink`. Try them in the [Markdown editor](https://fullbleed-engine.github.io/fullbleed-node/). |
| `css` | A local stylesheet applied after the default styles. HTML can also contain its own styles. |
| `font` | Optional local `.ttf` or `.otf` body font. |
| `images` | One attached PNG or JPEG path per line, relative to the source file’s folder. |
| `max-pages` | Default 100. A value from 1 through 1000 sets a hard limit. |
| `output` | A new PDF path. Defaults to `document.pdf`. Existing files are never replaced. |
| `artifact` | Name of the download. Defaults to `document`. Use an empty string for no upload. |

For `docs/guide.md` with `![Map](figures/map.png)`, place the image at
`docs/figures/map.png` and set `images: figures/map.png`. For HTML use
`<img src="assets/figures/map.png" alt="Map">` with that same input.
Markdown prints link text, escapes raw HTML and uses a label for remote or
unattached images. The renderer does not run JavaScript or fetch URLs.

All paths except image attachments start at the workspace root. Use forward
slashes and ordinary file names. Symlinks, parent traversal, hidden paths and
glob patterns are rejected. Keep HTML and CSS under 4,000,000 UTF-8 bytes
combined after Markdown conversion, and attachments under 64 MiB total.

## Use the result in another step

With `id: print`, the next step can use `${{ steps.print.outputs.pdf }}` for the
workspace-relative file path. The other outputs are `pages`, `sha256`,
`skipped-images` and `artifact-url`. A failed render stops the step.

The action sets up Node 24 and installs [locked dependencies](../pdf/package-lock.json)
in a temporary project on the runner. It needs network access for setup.
It uses `fullbleed@0.10.0` with [process isolation](process-isolation.md).
Your project needs no Node dependencies or build scripts. The
[check workflow](../.github/workflows/pdf-action.yml) exercises both authoring paths.

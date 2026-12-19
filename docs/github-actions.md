# Turn a Markdown or HTML file into a downloadable PDF

[Download this repository's workflow](https://github.com/fullbleed-engine/pdf-action/releases/download/v1.0.0/print.yml)
and save it as `.github/workflows/print.yml` on the default branch.

```yaml
name: Print README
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
      - uses: fullbleed-engine/pdf-action@fb9f255d3832976bbeef1b5c62e3cc4f364f4659 # v1.0.0
```

Open **Actions → Print README → Run workflow**. On a pull request the job
starts automatically. Select the run, then download **document** under
**Artifacts**. The ZIP contains `document.pdf`. Anyone with permission to
download the artifact can read it. Set `artifact: ''` to skip the upload.

For a one-page handout, copy [the field notes](../pdf/examples/notes.md) to
`guide.md` and replace the Fullbleed step with this one.

```yaml
      - uses: fullbleed-engine/pdf-action@fb9f255d3832976bbeef1b5c62e3cc4f364f4659 # v1.0.0
        id: print
        with:
          source: guide.md
          output: build/guide.pdf
          artifact: guide
          preview: true
          strict-images: true
```

The ZIP includes [the PDF](https://github.com/fullbleed-engine/pdf-action/releases/download/v1.0.0/guide.pdf)
and [a page preview](https://github.com/fullbleed-engine/pdf-action/releases/download/v1.0.0/guide.png).
Give each document a different output and artifact name.

## Print an existing HTML design

Keep the checkout step and replace the print step with the following. The
[Northstar HTML](../examples/invoice.html) and [CSS](../examples/invoice.css)
are a complete example.

```yaml
      - uses: fullbleed-engine/pdf-action@fb9f255d3832976bbeef1b5c62e3cc4f364f4659 # v1.0.0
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
| `source` | Defaults to `README.md`. UTF-8 `.md`, `.markdown`, `.html` or `.htm` file. |
| `paper` | `A4` by default, or `Letter`. An authored `@page` can override this. |
| `theme` | Markdown uses `field`, `studio` or `ink`. Try them in the [Markdown editor](https://fullbleed-engine.github.io/fullbleed-node/). |
| `css` | A local stylesheet applied after the default styles. HTML can also contain its own styles. |
| `font` | Optional local `.ttf` or `.otf` body font. |
| `images` | One attached PNG or JPEG path per line, relative to the source file’s folder. |
| `max-pages` | Default 100. A value from 1 through 1000 sets a hard limit. |
| `preview` | Set `true` to add 96 dpi PNGs in a new `<stem>-pages` folder. |
| `strict-images` | Set `true` for Markdown to fail if any picture would print as a label. |
| `expected-sha256` | Copy a reviewed PDF digest from the job summary. A mismatch fails after upload. |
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

A digest change can reflect metadata as well as visible edits. Review the
candidate PDF before updating the expected value. The `previews` output
contains the relative page directory if previews are enabled.

The [standalone action](https://github.com/fullbleed-engine/pdf-action/tree/v1.0.0) installs the locked Fullbleed 0.12.1
package in a temporary directory on the runner. It uses Node 24 and
[process isolation](process-isolation.md). Setup needs network access.

Existing `fullbleed-engine/fullbleed-node/pdf` pins still use the
[original action](../pdf/action.yml). Keep the same inputs when switching
to the standalone action and review a fresh render before pinning a digest.

# Compare PDFs in a browser, terminal or pull request

[Try the example](https://fullbleed-engine.github.io/fullbleed-node/compare/) ·
[Try an inserted page](https://fullbleed-engine.github.io/fullbleed-node/compare/#insert) ·
[Download the project](https://fullbleed-engine.github.io/fullbleed-node/compare/compare-project.zip)

Spot changes in print output, check page breaks and test new print CSS
against a PDF you already approved. Choose a PDF on each side or drop two
files on a card in original and revision order. The example has a different
print run on page 1, unchanged specifications on page 2 and a new date on
page 3. Use **Changes** to step through the areas, **Side by side** to
read the two pages or **Wipe** to check alignment.

Choose **Inserted page** to see a color proof inserted after page 1.
The page list shows one addition. **A2 → B3** pairs the original specifications
with their new location. Toggle **Match pages** to **By number** to see
what a fixed-position check would flag instead.

**Edit HTML** takes static HTML and print CSS. Paste your template or
change the example, then press **Render revision**. Fullbleed creates the
PDF in a worker. Download that revision to keep the exact file you reviewed.
The editor does not recover HTML from PDFs. Keep assets self-contained.

## Run locally

Use Node.js 22.13 or newer. In the extracted project directory run

```sh
npm ci --ignore-scripts
npm test
npm run sample
node check.mjs revisions/original.pdf revisions/insert.pdf --out review
```

The last command **exits with 1** because the proof is new. Open
`review/comparison.pdf` and `review/comparison.json`. Try the same path
twice without `--out` for a match, or substitute two PDFs from your own tool.

| Option | Effect |
| --- | --- |
| `--out NEW_DIRECTORY` | Save both reports. The parent must exist. Existing directories are refused. Omit this option to print the result only. |
| `--pairing content` | Match similar page previews in order. Use `number` for strict page positions. |
| `--tolerance 16` | Ignore differences up to this many units in each RGB channel. Choose an integer from 0 through 255. |

Exit **0** means a visual match, **1** means a completed comparison
found differences, and **2** means the check failed. Treat any other
exit or missing report as a failed check. Node uses PDF.js with the optional
native `@napi-rs/canvas` package. Install optional dependencies on a supported
platform. Pixel counts can differ between Node and browsers.

### Open the local editor

```sh
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory site
```

Open [localhost](http://127.0.0.1:8080/). Once built, the comparison uses
only files served here.

## Review PDFs in GitHub Actions

Commit an approved PDF and generate the candidate before this step.
Use the [workflow example](https://docs.fullbleed.dev/guides/pdf-regression-ci/)
for a pinned version or replace `main` with a reviewed commit. The check
runs after checkout on a GitHub-hosted runner with `contents: read`.

```yaml
- uses: fullbleed-engine/fullbleed-node/examples/compare@main
  id: compare
  with:
    original: tests/approved.pdf
    revision: build/current.pdf
```

Use workspace-relative paths with forward slashes and regular files.
The action selects Node.js 24, installs locked dependencies in a temporary
folder with package scripts disabled and summarizes every page. A changed,
inserted, removed or resized page fails the step. Set `fail-on-change: 'false'`
to collect results while establishing a baseline. Bad inputs and comparison
errors still fail. `pairing` and `tolerance` match the CLI options.

Read `steps.compare.outputs.different`, `added`, `removed` and `changed`
after a completed comparison. The `changed` count excludes additions and
removals. `report-directory` points to both reports in the runner's temporary
directory. Upload that directory only if everyone with artifact access may
read the filenames and document previews. Run checks on trusted PDFs with
the minimum permissions needed.

## What the comparison measures

- `reader.js` renders both PDFs with the same local copy of PDF.js. Pages
  are aligned at the top left on opaque white at 108 dpi.
- `pairing.js` compares 128-pixel previews by shared ink. It preserves
  order and covers every page exactly once. Blank pages, repeated
  designs, large edits and reordering can give ambiguous pairs. Review
  the mapping or choose by number. The preview only chooses the pairs.
  All comparisons use the full raster at the stated resolution.
- `compare.js` counts pixels where any RGB channel differs by more than
  the selected tolerance on a 0–255 scale. The percentage uses the full
  common canvas, including white padding. Touched 12 × 12 pixel tiles
  that share a side or corner form one area. The box around each area
  records the exact bounds of the affected pixels.
- Page sizes use the rotated visible viewport in PDF points. A change
  larger than 0.01 pt, or a page present in only one file, counts even
  when blank. Each document is limited to 20 MiB and 25 pages. Each
  paired canvas may have at most 5 million pixels and 6,000 per side.
  Use unlocked files.
- `report.js` turns results and smaller JPEG previews into a PDF with
  Fullbleed. On a changed page the report shows the largest compact edit
  side by side above the full-page view when one fits. A whole added or
  removed page keeps its original colors. Use **JSON** for filenames, sizes, counts and
  pixel bounds. `number` is the row in the comparison. `originalPage` and
  `revisionPage` are the 1-based source pages, or `null` when absent.
  Reports contain visible content. Check before sharing.

In the browser, files are processed in this tab. **Clear** removes the selected files,
editor contents and comparison results. Downloaded copies remain on disk.
Rendering and antialiasing can vary by browser. A visual match tells you
about these pixels only. Check links, text, accessibility, interactive
fields and print requirements separately.

The project uses the MIT license. The standalone build copies PDF.js
under Apache 2.0, its resource licenses, and the Fullbleed runtime notices
alongside the app.

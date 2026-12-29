# Compare PDFs in a browser

[Try the example](https://fullbleed-engine.github.io/fullbleed-node/compare/) ·
[Download the project](https://fullbleed-engine.github.io/fullbleed-node/compare/compare-project.zip)

Spot changes in print output, check page breaks and test new print CSS
against a PDF you already approved. Choose a PDF on each side or drop two
files on a card in original and revision order. The example has a different
print run on page 1, unchanged specifications on page 2 and a new date on
page 3. Use **Changes** to step through the areas, **Side by side** to
read the two pages or **Wipe** to check alignment.

**Edit HTML** takes static HTML and print CSS. Paste your template or
change the example, then press **Render revision**. Fullbleed creates the
PDF in a worker. Download that revision to keep the exact file you reviewed.
The editor does not recover HTML from PDFs. Keep assets self-contained.

## Run locally

Use Node.js 22.13 or newer and a static web server. In the project directory run

```sh
npm ci --ignore-scripts
npm test
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory site
```

Open [localhost](http://127.0.0.1:8080/). Once built, the comparison uses
only files served here. To recreate the two inputs without starting a
server, run `npm run sample` and open the PDFs in `revisions/`.

## What the comparison measures

- `reader.js` renders both PDFs with the same local copy of PDF.js. Pages
  are paired by number and aligned at the top left on opaque white at
  108 dpi. Inserting a page can shift all subsequent pairs.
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
  `fullbleed/browser`. Use **JSON** for filenames, sizes, counts and
  pixel bounds. Reports contain visible content. Check before sharing.

Files are processed in this tab. **Clear** removes the selected files,
editor contents and comparison results. Downloaded copies remain on disk.
Rendering and antialiasing can vary by browser. A visual match tells you
about these pixels only. Check links, text, accessibility, interactive
fields and print requirements separately.

The project uses the MIT license. The standalone build copies PDF.js
under Apache 2.0, its resource licenses, and the Fullbleed runtime notices
alongside the app.

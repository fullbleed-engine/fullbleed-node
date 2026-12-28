# Reprint your workbook report

This project contains your printable values (`data.json`), your column selection, sheet
name, header row, title and page settings (`settings.json`), and a small Node.js renderer.
The original workbook stays out of this download. Check both JSON files for sensitive
information before sharing them. Saved formula results can include data from other cells.

## Print the snapshot

Unzip into a new directory. In that directory use Node.js 22 or newer and npm.

```sh
npm ci --ignore-scripts
node render.mjs
```

Installation needs access to npm and the official SheetJS CDN. Rendering runs locally.
Open `report.pdf`. The script refuses to overwrite an existing file.

## Run the same layout against fresh data

```sh
node render.mjs june.xlsx june.pdf
```

Use a trusted, unencrypted `.xlsx` workbook containing the same worksheet name, header
row number and selected column letters and headings. A missing, renamed or hidden
field stops the run. Check duplicate or blank headings manually. The script takes all
nonempty visible rows below the heading, including any totals. Inspect the output before
distributing it. Recalculate and save formula cells in Excel first. The reader uses saved
values and does not run formulas, apply filters or reproduce Excel's page layout.

Keep to one simple table per sheet, without merged cells in the selected range.
Use up to 5 MB per file, 500 output rows, 64 columns, 5,000 output cells and 32 pages.
For wide tables, put your record identifier first so it repeats in each column group.
The demo uses the fonts bundled with Fullbleed.

Edit `report.mjs` to change the print CSS. Use the
[workbook editor](https://fullbleed-engine.github.io/fullbleed-node/xlsx/)
to select different columns or a new sheet, and download a fresh project.

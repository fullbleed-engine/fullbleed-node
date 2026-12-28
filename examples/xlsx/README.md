# Excel to PDF in the browser and Node.js

[Open a workbook](https://fullbleed-engine.github.io/fullbleed-node/xlsx/) ·
[Example XLSX](https://fullbleed-engine.github.io/fullbleed-node/xlsx/example.xlsx) ·
[Report PDF](https://fullbleed-engine.github.io/fullbleed-node/xlsx/example.pdf) ·
[Runnable project](https://fullbleed-engine.github.io/fullbleed-node/xlsx/example.zip)

Print the columns a customer needs from a larger spreadsheet. The editor reads a
trusted `.xlsx` file in a local worker and sends the selected display values to
[Fullbleed's table formatter](../../docs/tables.md). It works without an upload or
sign-in. The spreadsheet reader is a dependency of this example only.

## Make a packing list

1. Open the example and stay on **June orders**. For your own workbook, choose the
   sheet and set **Header row** to the row number containing your field names.
2. Clear **Revenue** and change the title to **Packing list**. Check **Rows** for
   customer names, order codes with leading zeros and dates. Blank rows below the
   heading drop out when every selected value is empty.
3. Pick A4 or Letter and a print style. Use **Enlarge** to check the typeset page.
   Switch to **Warehouse** to see a wider table. The first selected column repeats
   in each group, so you can match a quantity to its batch.
4. Choose **Download PDF** to print or **Node.js ZIP** to automate the next run.

## Repeat next month

Unzip the project. In its directory, with Node.js 22 or newer, run these commands.

```sh
npm ci --ignore-scripts
node render.mjs
node render.mjs next.xlsx next.pdf
```

The first render uses the selected snapshot and writes `report.pdf`. The next uses
the same sheet name, header row, column letters and headings against another
workbook. It stops if a selected column has moved, changed its label or become hidden.
Use unique headings so changes are detectable. Both commands refuse to overwrite
files. [Project instructions](START.md) cover settings and output limits.

To use this in a program, copy the reader and layout from the ZIP. The Node script
and the browser share the same table selection and CSS.

```js
import { readFile } from 'node:fs/promises';
import * as XLSX from 'xlsx';
import { prepareTable } from 'fullbleed/table';
import { renderPdf } from 'fullbleed';
import { readWorkbook, selectTable } from './workbook.mjs';
import { report } from './report.mjs';

const settings = JSON.parse(await readFile('settings.json', 'utf8'));
const sheets = readWorkbook(XLSX, await readFile('next.xlsx'));
const data = selectTable(sheets.find(s => s.name === settings.sheet), settings);
const { pdf } = await renderPdf({ ...report(prepareTable, data, settings), maxPages: 32 });
```

## What gets printed

- **Selected values.** The reader skips hidden sheets, rows and columns. It reads
  one table per sheet through the last visible record, including subtotals and
  footers. It reads saved visibility flags without applying filter rules.
- **Saved formula results.** Recalculate and save the workbook in Excel first.
  A result can expose information from another cell, including a hidden cell.
  A missing cached result in a selected field stops the print.
- **A new layout.** [SheetJS CE](https://docs.sheetjs.com/docs/getting-started/installation/frameworks/)
  formats values using the workbook's stored number formats. Check dates, currency
  and custom formats in **Rows**. Charts, images, macros, Excel styles, print
  areas and page breaks are outside this example.
- **A portable snapshot.** The ZIP contains selected display values, sheet name,
  column letters and headings, print settings, source and dependency lock.
  It omits the workbook itself. Check the two JSON files before sharing.
- **Small, trusted files.** Use an unencrypted XLSX up to 5 MB (20 MB unpacked)
  and 24 sheets. Each visible range can span 5,000 rows and 128 columns with
  100,000 cells total. Print up to 500 records, 64 columns, 5,000 cells and
  32 pages. Merges overlapping the selection need to be removed. For a range
  pasted from another app, [use CSV or TSV](https://fullbleed-engine.github.io/fullbleed-node/csv/).

## Test the editor from the repository root

Use Node.js 22+, Python 3.12 in a virtual environment and Chrome. The editor
shares a loopback server and the ZIP writer with the Markdown example.

```sh
npm ci --prefix examples/xlsx --ignore-scripts
node --test examples/xlsx/workbook.test.mjs
python -m pip install -r tools/browser-requirements.txt XlsxWriter==3.2.9
python examples/markdown/prepare.py
python examples/xlsx/prepare.py
python examples/xlsx/verify.py --browser chrome --samples
python examples/markdown/serve.py
```

Open `http://127.0.0.1:8000/xlsx/`. The checks save browser screenshots, PDFs,
ZIPs and hashes under `examples/markdown/output/checks/xlsx/`. The browser
workflow also runs the editor in Firefox and WebKit.

# Export a JavaScript table to PDF

For an Excel file, [choose a sheet and print columns](https://fullbleed-engine.github.io/fullbleed-node/xlsx/).
The [XLSX example](../examples/xlsx/) uses SheetJS to read the workbook and
`prepareTable` to format its displayed values. Download the project to run it with
`node render.mjs next.xlsx next.pdf`.

For delimited text, [print CSV and TSV](cli.md#print-csv-and-tsv) in the terminal
or use `prepareCsv` with `renderPdf` in a browser or Node.js.

Turn the rows you already use in an application into a paged report. Select
fields in print order. Extra properties stay out of the prepared document.
The first column repeats across wide sections so a reader can match each
value with its row.

[Filter a React table and download the PDF](https://fullbleed-engine.github.io/fullbleed-node/table/) ·
[Get the runnable project](https://fullbleed-engine.github.io/fullbleed-node/table/table-project.zip) ·
[See a four-page ledger](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.16.0/dispatch.pdf)

Use [a shared render queue](render-queue.md#queue-a-report-alongside-an-invoice)
to cap concurrent table exports alongside HTML and batch renders in Node.

## In Node.js

Install `fullbleed` with npm. Save this as `orders.mjs` and run `node orders.mjs`
in a directory where you can write `orders.pdf`. The example replaces that file.

```js
import { renderTablePdf } from 'fullbleed';
import { writeFile } from 'node:fs/promises';

const orders = [
  { sku: '0017', name: 'Maple stand', units: 12, cents: 550, cost: 310 },
  { sku: '0024', name: 'Linen apron', units: 8, cents: 2100, cost: 900 },
];
const { pdf, pages } = await renderTablePdf(orders, {
  title: 'Packing list',
  subtitle: 'Harbor Supply Co.   /   North warehouse',
  columns: [
    { key: 'sku', header: 'Item' },
    { key: 'name', header: 'Product' },
    { key: 'units', header: 'Qty', align: 'right' },
    { header: 'Value', align: 'right',
      value: row => '$' + (row.units * row.cents / 100).toFixed(2) },
  ],
  css: 'th { background: #183756; } td.fb-col-4 { font-weight: 700; }',
});
await writeFile('orders.pdf', pdf);
console.log(pages);
```

`renderTablePdf` accepts the usual [Node render options](../README.md#api)
including `fonts`, `previewDpi`, `maxPages`, `signal`, `timeoutMs` and `isolation`.
The table supplies the HTML and base styles. For an existing render queue, call
`queue.renderPdf(prepareTable(orders, options))`.

## In a browser

[Copy the renderer assets](../README.md#use-it-in-a-browser) to the same origin.
Import `prepareTable` in your application. Here a matrix uses the column list as
its headings. Every row must have exactly that many cells.

```js
import { createRenderer } from 'fullbleed/browser';
import { prepareTable } from 'fullbleed/table';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });
const input = prepareTable([['0017', 'Maple stand', 12], ['0024', 'Linen apron', 8]], {
  title: 'Pick list',
  columns: ['SKU', 'Product', { header: 'Qty', align: 'right' }],
});
const { pdf } = await renderer.renderPdf(input);
const blob = new Blob([pdf], { type: 'application/pdf' });
```

Use the Blob with your download link or preview. For a preview of each page,
pass `{ ...input, previewDpi: 96 }` to `renderPdf`. Preparing the table is
synchronous. The browser renderer runs layout in its worker.

## Print a filtered view

For AG Grid Community, [try the packing list](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/)
or [copy the TypeScript helper](../examples/ag-grid/agGridPdf.ts). Print the
flat client-side view in sort order, with a separate list of columns allowed
in the PDF. [Choose rows and fields](../examples/ag-grid/README.md#choose-rows-and-fields).

For MUI X Community, [try the React grid](https://fullbleed-engine.github.io/fullbleed-node/mui/)
or [add a PDF button to your grid](../examples/mui/README.md#add-a-button-to-an-existing-grid).
Use the filtered, sorted IDs across pages or restrict the report to the current
page or selection. Only visible fields you allow can appear.

Keep filtering and sorting in the application. Pass the row data in the order
you want to print. For example, to export a TanStack Table view of flat orders
with a single column header row, choose the printable fields and formatters
by column ID. The grid can also contain buttons or internal fields.

```js
function orderReport(table) {
  const printable = new Map([
    ['sku', { key: 'sku', header: 'Item' }],
    ['name', { key: 'name', header: 'Product' }],
    ['units', { key: 'units', header: 'Qty', align: 'right' }],
  ]);
  const columns = table.getVisibleLeafColumns()
    .map(column => printable.get(column.id))
    .filter(Boolean);
  const rows = table.getRowModel().rows.map(row => row.original);
  if (!rows.length || !columns.length) return null;
  return prepareTable(rows, { columns, title: 'Pick list' });
}
```

This example uses the current page. For all filtered and sorted rows before
client-side pagination, use `table.getPrePaginatedRowModel().rows` in v9 or
`table.getPrePaginationRowModel().rows` in v8. Enable the matching row models
and the column visibility feature. For only the selected rows in that order, add `.filter(row => row.getIsSelected())`
before mapping to originals. With server-side pagination, fetch the intended
records first. The browser only has the rows you supplied. A virtualized table
can export rows that are outside the visible viewport.

An accessor or rendered React cell can differ from the raw field. Use a
`value` function for the printed value. Treat hidden columns as a display
preference. For confidential data, also limit what the server returns.

## Columns, pages and styles

- **Records.** Each column is a property name, `{ key, header?, align? }` or
  `{ header, value: (row, index) => …, align? }`. Keys select own properties
  literally. Use a function for nested objects, currency and dates. Indexes
  start at zero. Each selected cell is read once, even when repeated.
- **Matrices.** Use heading strings or `{ header, align? }`. Preserve leading
  zeroes by passing codes as strings.
- **Cells.** Strings print as text, including any HTML tags. Newlines break
  lines. Finite numbers and booleans print as written. `null` gives a blank.
  Missing fields, `undefined`, objects and async results fail. Use an explicit
  fallback such as `value: row => row.note ?? ''`.
- **Page.** The defaults are `paper: 'A4'` and `orientation: 'portrait'`.
  For more room, try `paper: 'Letter', orientation: 'landscape', compact: true`.
  Long tables repeat their header after vertical page breaks. A row taller
  than a page can span pages.
- **Wide tables.** `columnsPerPage` defaults to 5 in portrait and 7 in
  landscape. Use 2–8. `repeatColumns` defaults to 1 and can be zero. Keep it
  below the page capacity and within the selected columns. For seven columns,
  capacity four and one repeated column, the first section prints 1–4 and
  the next prints 1, 5, 6 and 7. Each section starts on a new page.
- **Style.** Choose `theme: 'field'` (default), `'studio'` or `'ink'`. Use
  `align: 'left'`, `'center'` or `'right'` on a column. The `css` option appends
  trusted print rules. Target `.fb-title`, `.fb-subtitle`, `.fb-section`,
  `.fb-table` and `.fb-col-1` through `.fb-col-64`. Column numbers reflect the
  original selection across sections.
- **Limits.** Supply 1–10,000 rows, 1–64 selected columns and up to 4,000,000
  UTF-8 bytes of generated HTML and CSS together, including repeated cells.
  Character and line limits are 120/3 for titles, 240/4 for subtitles,
  80/3 for headings and 480/12 per cell. Length uses JavaScript string units.
  Split larger reports into smaller exports. The renderer's page, memory and
  time limits apply independently. Check a preview with your longest values.

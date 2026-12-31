# Export AG Grid Community to PDF with TypeScript

[Try the packing list](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/) ·
[Open the two-page PDF](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/packing-list.pdf) ·
[Get the project](https://fullbleed-engine.github.io/fullbleed-node/ag-grid/ag-grid-fullbleed.zip) ·
[Copy the helper](./agGridPdf.ts)

The grid shows eight lots at a time. **All matches** prints all 60 lots,
including rows outside the viewport. Choose **Harbor** to get 20 lots.
Select a lot, go to the next grid page and select another. Choose **Selected**
to print both. Clear **Show prices** for a packing list without dollar amounts.
Bay codes stay in the warehouse view.

The preview and download come from one Fullbleed render. Click the preview
to enlarge the page. Sorting, filtering, selecting rows or moving columns
invalidates the previous PDF. The **Reset** button restores the starting view.
All data is fictional.

## Run the example

Use Node.js 22.13 or later. Extract the project, open its directory and run

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm start
```

Open <http://127.0.0.1:4173/>. Edit the lots in `lots.ts` or the print CSS
in `app.ts`, rebuild and refresh. The ZIP pins AG Grid Community 37.0.0 and
Fullbleed 0.25.0. The latter bundles Fullbleed engine 2.5.51 and fonts.

## Add a button to an existing grid

Copy `agGridPdf.ts` into your TypeScript project. This example registers
`AllCommunityModule`. Use a flat grid with the client-side row model. Install
the renderer and copy its static files into the directory your app serves.

```sh
npm install --save-exact fullbleed@0.25.0
npx fullbleed-browser-assets public/fullbleed
```

Pass the grid API from `onGridReady` or `createGrid` to your click handler.
Match each ID to a `colId` or a field name in your grid. For example, the
starter gives its computed price column the ID `total`.

```ts
import type { GridApi } from 'ag-grid-community';
import { downloadGridPdf } from './agGridPdf';

export function printOrders(api: GridApi) {
  return downloadGridPdf(api, {
    assetBaseUrl: '/fullbleed/',
    fileName: 'orders.pdf',
    columns: ['lot', 'variety', 'store', { id: 'crates', align: 'right' }],
    scope: 'all',
    title: 'Packing list',
    compact: true,
  });
}
```

Await the promise and display errors in your UI. Serve the copied files,
including the worker, WebAssembly, fonts and notices, over HTTPS or localhost
on your app's origin. Adjust the directory URL for sites under a subpath.
The demo uses `new URL('./fullbleed/', location.href)`. It has no render
server. Grid rows stay in the browser.

## Choose rows and fields

| Option | What prints |
| --- | --- |
| `scope: 'all'` (default) | Every filtered row in grid sort order, across pages |
| `scope: 'page'` | The current grid page, with pagination enabled |
| `scope: 'selected'` | Selected rows that still match the filters, in grid sort order |
| `columns` | Visible columns whose IDs you explicitly list, in displayed order |

A grid page can occupy several sheets of paper. Empty results, an empty
selection in selected mode or zero authorized visible columns stop the export.
Give each column a stable ID. The helper reads committed data, so finish edits
before exporting. It skips pinned rows. For grouped, pivoted, tree, infinite
or server-side data, supply the intended flat records to `prepareTable` directly.

**Format and redact deliberately.** Grid headers, value getters and text
formatters are used. DOM renderers, buttons, icons, column pixel widths and screen
CSS are left out. AG Grid can return a raw value if its formatter returns
`null`. Omit private columns from the list even when they start hidden. For a
specific public representation, pass a print override such as
`{ id: 'note', header: 'Public note', value: row => row.publish ? row.note : null }`.
A print override replaces the display value entirely. Its `null` prints a blank.
Only send data to a browser the viewer is authorized to see.

## Customize a preview

`readGrid(api, { columns, scope })` takes a synchronous snapshot. It returns
a matrix of printable values and column headings. Pass them to
`prepareTable(rows, { columns, title, css })` from `fullbleed/table`, then call
`renderer.renderPdf({ ...input, previewDpi: 108 })`. See `app.ts` for cancellation,
preview navigation and saving the same bytes. The table supports A4 or Letter,
portrait or landscape, up to 10,000 rows and 64 columns within its text and
byte limits. The default portrait layout splits tables after five columns
and repeats the first column in each section. Use `columnsPerPage` and
`repeatColumns` to change that behavior.

[Table options and limits](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tables.md) ·
[Grid API](https://www.ag-grid.com/javascript-data-grid/grid-api/) ·
[Fullbleed](https://github.com/fullbleed-engine/fullbleed-node)

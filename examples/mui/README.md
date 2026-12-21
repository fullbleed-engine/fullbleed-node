# Export an MUI X Data Grid to PDF

[Try the survey](https://fullbleed-engine.github.io/fullbleed-node/mui/) ·
[Download the TypeScript project](https://fullbleed-engine.github.io/fullbleed-node/mui/mui-grid-project.zip) ·
[Read the two-page result](https://fullbleed-engine.github.io/fullbleed-node/mui/shorebird-survey.pdf)

This React example uses the Community edition of MUI X Data Grid. Sort **Count**,
check rows on different pages and choose **Selected**. Search for a station.
Only checked rows that still match will print. The sample has 48 fictional
observations and shows seven per screen. Observer names stay off the PDF.

## Run the example

Use Node 22.13+ and npm. Extract the ZIP and run these commands in its directory.

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm start
```

Open [the local app](http://127.0.0.1:4173/). The static build and its local
worker assets are in `site/`. The prepared document stays in your browser.
`observations.ts` defines the sample rows, columns and computed counts.
`app.tsx` contains the print CSS and the controlled grid.

## Add a button to an existing grid

For an app using MUI X Community, copy [gridPdf.ts](gridPdf.ts) beside your
component. Install the renderer and copy its matching worker, fonts and
WebAssembly module into a public directory served by your application.

```sh
npm install fullbleed@0.16.0
npx fullbleed-browser-assets public/fullbleed
```

Use the same API ref you pass to the grid. Call the helper after the grid
mounts. For example, this handler prints all matching rows in grid order.

```tsx
import { useGridApiRef } from '@mui/x-data-grid';
import { downloadGridPdf } from './gridPdf';

// Inside your component, with <DataGrid apiRef={apiRef} ... />.
const apiRef = useGridApiRef();
async function savePdf() {
  await downloadGridPdf(apiRef, {
    fields: ['id', 'species', 'station', 'count'],
    scope: 'all',
    title: 'Shorebird survey',
    fileName: 'survey.pdf',
    assetBaseUrl: new URL('/fullbleed/', location.origin),
  });
}
```

Wire `savePdf` to your button. Disable it while saving and report any rejected
promise to the user. Adjust the asset path if your site has a base path.
Call `prepareGridPdf` instead when you need the HTML and CSS before rendering.
[usePreview.ts](usePreview.ts) shows how to cancel stale renders and keep the
preview and download on the same version.

## What prints

- **all** uses the filtered and sorted client rows, including rows outside the viewport.
- **page** uses the current grid page. A grid page can span several sheets.
- **selected** intersects the filtered rows with MUI's selection, including its
  select-all model. No match produces an error. It never expands an empty
  selection to every row.
- The `fields` allowlist intersects visible columns in grid order. Action
  columns and columns marked `disableExport` are skipped. The grid supplies
  each cell's `formattedValue`. Set `valueFormatter` for dates, objects,
  custom components or masked data. A `renderCell` widget alone does not
  change the exported value. Treat your formatters as part of your export policy.
- Data is plain text. Use trusted print CSS for appearance. The table repeats
  headers and can split wide grids into sections. See [table options](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/tables.md).

This starter targets flat, client-side grids. Export rows you have loaded. For
a server-side dataset, enforce permissions and rerun the filter and sort on the
server before calling `prepareTable` from `fullbleed/table`. The browser cannot
supply records it never received. The sample targets MUI X 9.20.0, React 19.3.1
and Fullbleed 0.16.0. It uses the grid data model and a separate print stylesheet.

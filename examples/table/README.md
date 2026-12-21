# Export a TanStack Table to PDF in React

[Try the browser demo](https://fullbleed-engine.github.io/fullbleed-node/table/) · [Fullbleed table guide](https://github.com/fullbleed-engine/fullbleed-node/blob/v0.16.0/docs/tables.md)

Use Node.js 22 or newer. From this directory run

```sh
npm ci --ignore-scripts
npm run build
npm run sample
```

The sample writes `dispatch-sheet.pdf` once. Rename the file before rerunning.
Serve the `site` directory over HTTP. For example, with Python installed, run
`python -m http.server 8080 --bind 127.0.0.1 --directory site` and open
[localhost](http://127.0.0.1:8080/). The browser uses a worker and loads its
engine and fonts from the same origin. Opening the HTML file directly will fail.

## Adapt your export

- Replace the fictional records in `orders.js`. Give each row a stable, unique ID.
  The `sku` string keeps its leading zeroes. `amount` and `money` are shared
  by the grid and PDF.
- Add new fields to the grid's `columns`. Only add fields intended for
  the report to `printFields`. Keep private data off the client entirely.
- In `app.jsx`, `getRowModel()` returns the current page.
  `getPrePaginatedRowModel()` returns filtered, sorted rows across pages in
  TanStack Table 9. For TanStack Table 8 the equivalent is
  `getPrePaginationRowModel()`. Selection is intersected with those rows.
  Load the full result on your server if the browser only holds one page.
- `report` prepares one document for the browser renderer and Node.
  It handles flat records. For grouped data, choose how group rows and totals
  should appear before calling it. Update `sample.mjs` if you change the columns.
- `useReport` cancels stale renders and revokes temporary URLs. The preview
  and download come from the same render. This demo uses a small local
  dataset. For large inputs, render on demand and check the package limits.

Run `npm run build` again after changes. Serve the complete `site` directory,
including the license files. The sample order data and project source are MIT licensed.

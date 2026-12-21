// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  tableFeatures, useTable, columnFilteringFeature, columnVisibilityFeature,
  rowSortingFeature, rowSelectionFeature, rowPaginationFeature, sortFns, filterFns,
  createSortedRowModel, createFilteredRowModel, createPaginatedRowModel,
} from '@tanstack/react-table';
import { createRenderer } from 'fullbleed/browser';
import { columns, orders, report, money } from './orders.js';

const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', location.href) });
const features = tableFeatures({
  columnFilteringFeature, columnVisibilityFeature, rowSortingFeature,
  rowSelectionFeature, rowPaginationFeature, sortFns, filterFns,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
});

// Only offer the exact bytes used for the current preview. Ignore stale jobs.
function useReport(input) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const key = input && JSON.stringify(input);
  useEffect(() => {
    setResult(null);
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    const urls = [];
    function url(bytes, type) {
      const href = URL.createObjectURL(new Blob([bytes], { type }));
      urls.push(href);
      return href;
    }
    async function render() {
      try {
        const { pdf, previews } = await renderer.renderPdf({
          ...JSON.parse(key), previewDpi: 96, signal,
        });
        if (signal.aborted) return;
        setResult({ key, pdf: url(pdf, 'application/pdf'),
          pages: previews.map(page => url(page, 'image/png')) });
      } catch (error) {
        if (!signal.aborted) setResult({ key, error: error.message || 'Could not render the PDF.' });
      }
    }
    const timer = setTimeout(render, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
      urls.forEach(href => URL.revokeObjectURL(href));
    };
  }, [key, retry]);
  return [result?.key === key ? result : null, () => setRetry(n => n + 1)];
}

function App() {
  const table = useTable({
    features, columns, data: orders, getRowId: order => order.sku,
    initialState: { pagination: { pageSize: 6, pageIndex: 0 } },
  });
  const [scope, setScope] = useState('all');
  const current = table.getRowModel().rows;
  const filtered = table.getPrePaginatedRowModel().rows;
  const selected = filtered.filter(row => row.getIsSelected());
  const rows = { all: filtered, page: current, selected }[scope];
  const visible = table.getVisibleLeafColumns();
  const input = report(rows.map(row => row.original), visible.map(col => col.id));
  const [result, retry] = useReport(input);
  const product = table.getColumn('product');
  const total = table.getColumn('total');
  const pages = table.getPageCount();
  const page = table.state.pagination.pageIndex;
  const empty = filtered.length ? 'Select at least one matching row.' : 'No matching products.';
  return <>
    <header><div className="wrap bar">
      <a className="brand" href="https://fullbleed.dev/">
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="6" fill="currentColor"/>
          <path d="M9 4v20h19M23 28V8H4" stroke="#daff95" fill="none" strokeWidth="3"/>
        </svg>Fullbleed</a>
      <a className="project" href={PROJECT_URL} download>Download source <span aria-hidden="true">↓</span></a>
    </div></header>
    <main className="wrap">
      <p className="eyebrow">React &nbsp; / &nbsp; TanStack Table</p>
      <h1>Export a table to PDF</h1>
      <p className="lede">Sort the sample orders, filter by product or pick a few rows. The PDF updates in your browser.</p>
      <div className="layout">
        <section aria-label="Orders">
          <div className="tools">
            <input type="search" aria-label="Filter products" placeholder="Filter products"
              value={product.getFilterValue() ?? ''} onChange={e => {
                product.setFilterValue(e.target.value);
                table.setPageIndex(0);
              }}/>
            <label><input type="checkbox" checked={total.getIsVisible()}
              onChange={e => total.toggleVisibility(e.target.checked)}/>Show values</label>
          </div>
          <table aria-label="Sample orders">
            <thead><tr><th aria-label="Select"></th>{visible.map(col => {
              const sort = col.getIsSorted();
              return <th key={col.id} data-id={col.id} scope="col"
                aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none'}>
                <button type="button" onClick={() => { col.toggleSorting(); table.setPageIndex(0); }}>
                  {col.columnDef.header} <span aria-hidden="true">{sort === 'asc' ? '↑' : sort === 'desc' ? '↓' : '↕'}</span>
                </button>
              </th>;
            })}</tr></thead>
            <tbody>{current.map(row => <tr key={row.id} className={row.getIsSelected() ? 'chosen' : ''}>
              <td><input type="checkbox" aria-label={'Select ' + row.original.product}
                checked={row.getIsSelected()} onChange={e => row.toggleSelected(e.target.checked)}/></td>
              {visible.map(col => <td key={col.id} data-id={col.id}>
                {col.id === 'total' ? money(row.getValue(col.id)) : row.getValue(col.id)}
              </td>)}
            </tr>)}
            {!current.length && <tr><td colSpan={visible.length + 1}>No matching products.</td></tr>}</tbody>
          </table>
          <div className="paging">
            <button type="button" onClick={() => table.resetRowSelection(true)}
              disabled={!Object.keys(table.state.rowSelection).length}>Clear selection</button>
            <span>{pages ? (page + 1) + ' / ' + pages : '0 / 0'}</span>
            <button aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>←</button>
            <button aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>→</button>
          </div>
          <fieldset>
            <legend>Include in PDF</legend>
            {[['all', 'All matches', filtered], ['page', 'This page', current], ['selected', 'Selected', selected]].map(([id, text, list]) =>
              <label key={id}><input type="radio" name="scope" value={id} checked={scope === id}
                onChange={() => setScope(id)}/>{text} ({list.length})</label>)}
          </fieldset>
          <p className="hint">Selected rows must also match the filter.</p>
        </section>
        <section className="proof" aria-label="PDF preview">
          <div className="proofbar">
            <span role="status">{!input ? empty : result?.error ? 'Render failed' : !result ? 'Preparing PDF…' :
              rows.length + (rows.length === 1 ? ' row' : ' rows') + ' · ' +
              result.pages.length + (result.pages.length === 1 ? ' page' : ' pages')}</span>
            {result?.pdf ? <a className="save" href={result.pdf} download="dispatch-sheet.pdf">Download PDF</a>
              : <button className="save" disabled>Download PDF</button>}
          </div>
          {result?.error && <p role="alert">{result.error} <button onClick={retry}>Try again</button></p>}
          <div className="paper">{result?.pages?.map((src, i) =>
            <img key={src} src={src} alt={'Dispatch sheet, page ' + (i + 1)}/>)}</div>
        </section>
      </div>
      <footer>
        <a href="https://github.com/fullbleed-engine/fullbleed-node/blob/v0.16.0/docs/tables.md">Table API guide ↗</a>
        <a href="./licenses.txt">Licenses</a>
        <a href="https://fullbleed-engine.github.io/fullbleed-node/csv/">Use your own CSV ↗</a>
      </footer>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);

// SPDX-License-Identifier: MIT
// Copy this file into a React project using MUI X Community and fullbleed.
import {
  gridFilteredSortedRowIdsSelector,
  gridPaginatedVisibleSortedGridRowIdsSelector,
  gridVisibleColumnDefinitionsSelector,
  type GridRowId, type useGridApiRef,
} from '@mui/x-data-grid';
import { createRenderer } from 'fullbleed/browser';
import { prepareTable, type TableCell, type TableOptions } from 'fullbleed/table';

export type GridPdfScope = 'all' | 'page' | 'selected';
type Ref = ReturnType<typeof useGridApiRef>;
type Row = { id: GridRowId };
type Options = Omit<TableOptions<Row>, 'columns'> & {
  /** Explicit print allowlist. The grid still controls order, visibility and disableExport. */
  fields: readonly string[];
  scope: GridPdfScope;
};

function text(value: unknown, field: string): TableCell {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return value;
  throw new TypeError('Provide a plain text valueFormatter for ' + field + '.');
}

/** Snapshot a flat client-side grid once after mount, before any asynchronous work. */
export function prepareGridPdf(apiRef: Ref, { fields, scope, ...print }: Options) {
  const api = apiRef.current;
  if (!api) throw new Error('Wait for the grid to mount.');
  if (!Array.isArray(fields) || !fields.every(f => typeof f === 'string')) {
    throw new TypeError('List the fields that may be printed.');
  }
  const allowed = new Set(fields);
  const columns = gridVisibleColumnDefinitionsSelector(apiRef).filter(
    col => allowed.has(col.field) && !col.disableExport && col.type !== 'actions',
  );
  if (!columns.length) throw new Error('Show at least one printable column.');

  let ids: GridRowId[];
  switch (scope) {
    case 'page':
      ids = gridPaginatedVisibleSortedGridRowIdsSelector(apiRef);
      break;
    case 'all':
      ids = gridFilteredSortedRowIdsSelector(apiRef);
      break;
    case 'selected':
      // MUI can represent "select all" as a set of *excluded* IDs.
      ids = gridFilteredSortedRowIdsSelector(apiRef).filter(id => api.isRowSelected(id));
      break;
    default:
      throw new TypeError('Choose all, page or selected rows.');
  }
  if (!ids.length) throw new Error(scope === 'selected'
    ? 'Select a row that matches your filters.' : 'No rows to print. Try a different filter.');

  return prepareTable(ids.map(id => ({ id })), {
    ...print,
    columns: columns.map(({ field, headerName, align }) => ({
      header: headerName?.trim() || field,
      align,
      // Never fall back to the raw value if a formatter has suppressed it.
      value: ({ id }: Row) => text(api.getCellParams(id, field).formattedValue, field),
    })),
  });
}

/** Make a local PDF from the view at click time. Call from a browser event handler. */
export async function downloadGridPdf(apiRef: Ref, options: Options & {
  assetBaseUrl: string | URL;
  fileName?: string;
  signal?: AbortSignal;
}) {
  const { assetBaseUrl, fileName = 'grid.pdf', signal, ...view } = options;
  const input = prepareGridPdf(apiRef, view);
  const renderer = createRenderer({ assetBaseUrl });
  const { pdf } = await renderer.renderPdf({ ...input, signal });
  signal?.throwIfAborted();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  link.download = fileName;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser time to resolve the download before releasing it.
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
}

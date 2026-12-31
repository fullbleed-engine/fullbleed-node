// SPDX-License-Identifier: MIT
// A flat, client-side AG Grid Community table. Register AllCommunityModule first.
import type { GridApi, IRowNode } from 'ag-grid-community';
import { createRenderer } from 'fullbleed/browser';
import { prepareTable, type TableCell, type TableOptions } from 'fullbleed/table';

export type RowScope = 'all' | 'page' | 'selected';
export type PrintColumn<Row> = string | {
  id: string;
  header?: string;
  align?: 'left' | 'center' | 'right';
  /** Replaces AG Grid's display value entirely. Return null for a blank cell. */
  value?: (row: Row) => TableCell;
};
export interface GridView<Row> {
  /** Allowed column IDs. Order and visibility come from the grid at export time. */
  columns: readonly PrintColumn<NoInfer<Row>>[];
  scope?: RowScope;
}
type Layout = Omit<TableOptions<TableCell[]>, 'columns'>;

/** Read committed values synchronously. No grid objects or original records in the result. */
export function readGrid<Row>(api: GridApi<Row>, { columns, scope = 'all' }: GridView<Row>) {
  if (api.isDestroyed()) throw new Error('Wait for the grid to mount.');
  const model = api.getGridOption('rowModelType') ?? 'clientSide';
  if (model !== 'clientSide' || api.getGridOption('treeData') || api.getGridOption('pivotMode')) {
    throw new TypeError('Use flat, client-side rows.');
  }
  if (scope !== 'all' && scope !== 'page' && scope !== 'selected') {
    throw new TypeError('Choose all, page or selected rows.');
  }
  if (scope === 'page' && !api.getGridOption('pagination')) {
    throw new Error('Enable pagination to export a page.');
  }
  if (!Array.isArray(columns) || !columns.length) throw new TypeError('List the printable column IDs.');
  const allowed = new Map<string, Exclude<PrintColumn<Row>, string>>();
  for (const item of columns) {
    const spec = typeof item === 'string' ? { id: item } : item;
    if (!spec || typeof spec.id !== 'string' || !spec.id.trim() || allowed.has(spec.id) ||
        api.getColumn(spec.id)?.getColId() !== spec.id) {
      throw new TypeError('Supply unique column IDs from the grid.');
    }
    if ('value' in spec && typeof spec.value !== 'function') {
      throw new TypeError('A print override must be a function.');
    }
    allowed.set(spec.id, spec);
  }
  const fields = api.getAllDisplayedColumns().flatMap(column => {
    const id = column.getColId();
    const spec = allowed.get(id);
    if (!spec) return [];
    const header = spec.header ?? (api.getDisplayNameForColumn(column, 'header') || id);
    return [{ column, header, align: spec.align, value: spec.value }];
  });
  if (!fields.length) throw new Error('Show at least one printable column.');
  if (fields.length > 64) throw new RangeError('Choose at most 64 columns.');

  const size = scope === 'page' ? api.paginationGetPageSize() : Infinity;
  const start = scope === 'page' ? api.paginationGetCurrentPage() * size : 0;
  const rows: TableCell[][] = [];
  api.forEachNodeAfterFilterAndSort((node: IRowNode<Row>, index) => {
    if (node.rowPinned) return;
    if (node.group || node.footer || node.data == null) throw new TypeError('Use flat data rows.');
    if (index < start || index >= start + size || (scope === 'selected' && !node.isSelected())) return;
    if (rows.length === 10_000) throw new RangeError('Choose at most 10,000 rows.');
    const data = node.data;
    rows.push(fields.map(({ column, value }) => {
      // Never fall back to a cell value when a print override returns null.
      const cell = value ? value(data) : api.getCellValue<unknown>({
        rowNode: node, colKey: column, useFormatter: true, from: 'data',
      }) ?? null;
      if (cell === null || typeof cell === 'boolean' || typeof cell === 'string' ||
          (typeof cell === 'number' && Number.isFinite(cell))) return cell;
      throw new TypeError('Print a string, finite number, boolean or null.');
    }));
  });
  if (!rows.length) throw new Error(scope === 'selected'
    ? 'Select a row that matches the current filters.' : 'No matches. Try a different filter.');
  return { rows, columns: fields.map(({ header, align }) => ({ header, align })) };
}

/** For a one-click export. Use readGrid and prepareTable separately for live previews. */
export async function downloadGridPdf<Row>(api: GridApi<Row>, options: GridView<Row> & Layout & {
  assetBaseUrl: string | URL;
  fileName?: string;
  signal?: AbortSignal;
}) {
  const { assetBaseUrl, fileName = 'grid.pdf', signal, columns, scope, ...layout } = options;
  const view = readGrid(api, { columns, scope });
  const input = prepareTable(view.rows, { ...layout, columns: view.columns });
  const { pdf } = await createRenderer({ assetBaseUrl }).renderPdf({ ...input, signal });
  signal?.throwIfAborted();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  link.download = fileName;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
  }
}

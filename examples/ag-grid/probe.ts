// SPDX-License-Identifier: MIT
// Independent grid for the developer checks. Never copied to the deployed site.
import { AllCommunityModule, createGrid, ModuleRegistry } from 'ag-grid-community';
import { downloadGridPdf, readGrid, type PrintColumn } from './agGridPdf';

const data = [
  { id: 'A', name: '<b>Fig & Fern</b>', price: 200, private: 'OWNER-A', hidden: 'HIDE-A' },
  { id: 'B', name: 'Plum', price: 900, private: 'OWNER-B', hidden: 'HIDE-B' },
];
type Item = (typeof data)[number];
const fields: PrintColumn<Item>[] = [
  'hidden', { id: 'price', align: 'right' }, 'name',
  { id: 'private', header: 'Public note', value: row => row.id === 'A' ? null : 'Packed' },
];
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Unexpected result ' + JSON.stringify(actual));
  }
}
function rejects(fn: () => unknown, includes: string) {
  try { fn(); } catch (e) {
    if (e instanceof Error && e.message.includes(includes)) return;
    throw e;
  }
  throw new Error('Expected rejection for ' + includes);
}

ModuleRegistry.registerModules([AllCommunityModule]);
const grid = document.getElementById('app')!;
grid.style.cssText = 'width:520px;height:280px';
const api = createGrid<Item>(grid, {
  columnDefs: [
    { field: 'name', headerValueGetter: () => 'Customer', editable: true },
    { field: 'price', valueFormatter: p => '$' + (p.value / 100).toFixed(2) },
    { field: 'private' },
    { field: 'hidden', hide: true },
    { colId: 'staff', valueGetter: () => 'STAFF-ONLY' },
  ],
  rowData: data,
  onFirstDataRendered() {
    // A changing header, an invisible authorized field and an unlisted visible field.
    const snap = readGrid(api, { columns: fields });
    equal(snap.columns.map(c => c.header), ['Customer', 'Price', 'Public note']);
    equal(snap.rows, [[data[0].name, '$2.00', null], ['Plum', '$9.00', 'Packed']]);
    rejects(() => readGrid(api, { columns: fields, scope: 'page' }), 'pagination');
    rejects(() => readGrid(api, { columns: ['hidden'] }), 'Show');
    rejects(() => readGrid(api, { columns: ['name', 'name'] }), 'unique');
    rejects(() => readGrid(api, { columns: ['missing'] }), 'unique');
    rejects(() => readGrid(api, { columns: [{ id: 'price', value: () => NaN }] }), 'finite');
    rejects(() => readGrid(api, { columns: fields, scope: 'selected' }), 'Select');
    api.applyColumnState({ state: [{ colId: 'price', pinned: 'left', sort: 'desc' }] });
    equal(readGrid(api, { columns: fields }).rows, [
      ['$9.00', 'Plum', 'Packed'], ['$2.00', data[0].name, null],
    ]);
    equal(snap.rows[1], ['Plum', '$9.00', 'Packed']);
    const button = document.createElement('button');
    button.textContent = 'Export';
    button.onclick = () => {
      const output = downloadGridPdf(api, {
        columns: fields, title: 'Pickup', fileName: 'pickup.pdf', assetBaseUrl: './fullbleed/',
      });
      // A change after the click must not affect the download.
      api.setColumnsVisible(['hidden'], true);
      api.setGridOption('rowData', []);
      void output;
    };
    document.body.append(button);
  },
});

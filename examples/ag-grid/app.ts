// SPDX-License-Identifier: MIT
import { AllCommunityModule, createGrid, ModuleRegistry, themeQuartz } from 'ag-grid-community';
import { createRenderer } from 'fullbleed/browser';
import { prepareTable } from 'fullbleed/table';
import { readGrid, type RowScope } from './agGridPdf';
import { lots, type Lot } from './lots';

declare const PROJECT_URL: string;
declare const FRUIT: string;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const find = el<HTMLInputElement>('find');
const route = el<HTMLSelectElement>('route');
const prices = el<HTMLInputElement>('prices');
const save = el<HTMLAnchorElement>('save');
const image = el<HTMLImageElement>('preview');
const zoom = document.querySelector('dialog')!;
el('enlarge').onclick = () => {
  el<HTMLImageElement>('large').src = image.src;
  el('zoom-title').textContent = el('number').textContent;
  zoom.showModal();
  zoom.scrollTop = 0;
};
const message = el('message');
const back = el<HTMLButtonElement>('back');
const forward = el<HTMLButtonElement>('forward');
const prev = el<HTMLButtonElement>('prev');
const next = el<HTMLButtonElement>('next');
el<HTMLAnchorElement>('project').href = PROJECT_URL;
const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', location.href) });
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const css = `
  @page {
    @bottom-left { color:#486956 }
    @bottom-center { content:"GROVE SUPPLY   /   DISPATCH"; font: 700 8pt Inter; color:#42674c }
  }
  .fb-heading {
    background: #f3f6e8 url(assets/fruit.svg) no-repeat right 13pt center;
    background-size: 72pt 60pt;
    border-top: 4pt solid #fd7733;
    padding: 14pt 16pt 15pt; margin-bottom: 14pt;
  }
  .fb-title { color: #153f32; font-size:30pt; line-height:35pt }
  .fb-subtitle { color:#42614e; font-weight:700; font-size:9pt }
  th { background: #174334 }
  td { border-color: #e1e8db }
  tbody tr:nth-child(even) td { background:#f5f7ec }
`;
const assets = { 'fruit.svg': new TextEncoder().encode(FRUIT) };
let revision = 0;
let pending: AbortController | undefined;
let timer: number | undefined;
let urls: string[] = [];
let pdf: string | undefined;
let page = 0;

function show(index: number) {
  page = index;
  back.disabled = index === 0;
  forward.disabled = index + 1 >= urls.length;
  el('number').textContent = urls.length ? `PDF · ${index + 1} of ${urls.length}` : 'PDF preview';
  el('enlarge').hidden = !urls.length;
  if (zoom.open) zoom.close();
  if (urls.length) {
    image.src = urls[index];
    image.alt = `Packing list preview, page ${index + 1} of ${urls.length}`;
  } else {
    image.removeAttribute('src');
  }
}

function clearResult() {
  save.removeAttribute('href');
  save.setAttribute('aria-disabled', 'true');
  if (pdf) {
    // Let a download in progress finish even when a filter changes immediately.
    const last = pdf;
    setTimeout(() => URL.revokeObjectURL(last), 30_000);
    pdf = undefined;
  }
  urls.forEach(url => URL.revokeObjectURL(url));
  urls = [];
  show(0);
}

function refresh() {
  const job = ++revision;
  clearTimeout(timer);
  pending?.abort();
  clearResult();
  el('count').textContent = '';
  message.hidden = false;
  message.textContent = 'Updating preview…';
  timer = window.setTimeout(() => render(job), 145);
}

async function render(job: number) {
  if (api.isDestroyed() || job !== revision) return;
  const total = api.paginationGetRowCount();
  const size = api.paginationGetPageSize();
  const index = api.paginationGetCurrentPage();
  const start = total ? index * size : 0;
  const end = Math.min(total, start + size);
  el('range').textContent = total === 1 ? '1 lot' : total ? `${start + 1}–${end} of ${total} lots` : 'No lots';
  el('grid').style.height = (61 + Math.max(3, end - start) * 43) + 'px';
  let selected = 0;
  api.forEachNodeAfterFilterAndSort(node => { if (node.isSelected()) selected++; });
  el('selection').textContent = selected ? ' (' + selected + ')' : '';
  prev.disabled = index === 0;
  next.disabled = end >= total;
  const scope = document.querySelector<HTMLInputElement>('input[name=scope]:checked')!.value as RowScope;
  const controller = pending = new AbortController();
  try {
    // A positive list by colId. Bay is visible in the warehouse and never included.
    const { rows, columns } = readGrid(api, { scope, columns: [
      'lot', 'variety', 'store', { id: 'crates', align: 'right' }, { id: 'total', align: 'right' },
    ] });
    const amount = rows.length + (rows.length === 1 ? ' lot' : ' lots');
    const label = route.value || 'All routes';
    const input = prepareTable(rows, {
      columns, title: 'Packing list', subtitle: `GROVE SUPPLY     /     ${label}     /     ${amount}`,
      css, compact: true,
    });
    el('count').textContent = amount;
    const result = await renderer.renderPdf({ ...input, assets, previewDpi: 108, signal: controller.signal });
    if (job !== revision) return;
    urls = result.previews.map(bytes => URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
    pdf = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
    message.hidden = true;
    show(0);
    el('count').textContent = amount + ' · ' + result.pages + (result.pages === 1 ? ' page' : ' pages');
    save.href = pdf;
    save.removeAttribute('aria-disabled');
  } catch (error) {
    if (job !== revision) return;
    clearResult();
    message.hidden = false;
    message.textContent = error instanceof Error ? error.message : 'The PDF could not be created.';
  }
}

ModuleRegistry.registerModules([AllCommunityModule]);
const api = createGrid<Lot>(el('grid'), {
  theme: themeQuartz.withParams({
    backgroundColor: '#ffffff', foregroundColor: '#183a2f', accentColor: '#21674d',
    headerBackgroundColor: '#eef3ea', headerTextColor: '#435e4c',
    borderColor: '#d1dcd0', rowBorder: { color: '#e8ede6' }, fontFamily: 'Inter, sans-serif',
    fontSize: 13, headerFontSize: 12, headerFontWeight: 650, cellHorizontalPadding: 9,
    selectedRowBackgroundColor: '#e9f3d9', rowHoverColor: '#f2f6e9',
  }),
  rowData: lots,
  getRowId: ({ data }) => data.lot,
  rowSelection: { mode: 'multiRow', selectAll: 'filtered' },
  selectionColumnDef: { width: 38, pinned: 'left' },
  defaultColDef: { flex: 1, resizable: true, sortable: true },
  columnDefs: [
    { field: 'lot', minWidth: 78, cellClass: 'lot' },
    { field: 'variety', headerName: 'Fruit', minWidth: 129, flex: 1.5,
      cellRenderer: ({ data }: { data: Lot }) => {
        const label = document.createElement('span');
        label.className = 'variety';
        label.style.setProperty('--color', data.color);
        label.textContent = data.variety;
        return label;
      } },
    { field: 'store', minWidth: 112, flex: 1.4 },
    { field: 'crates', minWidth: 84, type: 'numericColumn' },
    { colId: 'total', headerName: 'Price', minWidth: 94, type: 'numericColumn', flex: 1.12,
      valueGetter: ({ data }) => data ? data.crates * data.price : null,
      valueFormatter: ({ value }) => dollars.format(value / 100) },
    { field: 'bay', minWidth: 68, cellClass: 'bay' },
  ],
  pagination: true, paginationPageSize: 8, paginationPageSizeSelector: false,
  suppressPaginationPanel: true, rowHeight: 43, headerHeight: 42,
  suppressDragLeaveHidesColumns: true, ensureDomOrder: true,
  isExternalFilterPresent: () => !!(route.value || find.value.trim()),
  doesExternalFilterPass({ data }) {
    if (!data || (route.value && data.route !== route.value)) return false;
    const query = find.value.trim().toLowerCase();
    return [data.lot, data.variety, data.store].some(s => s.toLowerCase().includes(query));
  },
  onFirstDataRendered: refresh, onModelUpdated: refresh, onSelectionChanged: refresh,
  onPaginationChanged: refresh, onDisplayedColumnsChanged: refresh, onColumnMoved: refresh,
});

// Grid callbacks can arrive after the control event. Invalidate the previous
// PDF in the same turn, before the user can download it with stale prices or rows.
function changeGrid(action: () => void) {
  return () => {
    refresh();
    action();
  };
}

route.onchange = find.oninput = changeGrid(() => api.onFilterChanged());
prices.onchange = changeGrid(() => api.setColumnsVisible(['total'], prices.checked));
prev.onclick = changeGrid(() => api.paginationGoToPreviousPage());
next.onclick = changeGrid(() => api.paginationGoToNextPage());
back.onclick = () => show(page - 1);
forward.onclick = () => show(page + 1);
document.querySelectorAll<HTMLInputElement>('input[name=scope]').forEach(radio => radio.onchange = refresh);
el('reset').onclick = () => {
  find.value = route.value = '';
  prices.checked = true;
  document.querySelector<HTMLInputElement>('input[value=all]')!.checked = true;
  api.deselectAll();
  api.resetColumnState();
  api.onFilterChanged();
  api.paginationGoToFirstPage();
  refresh();
};

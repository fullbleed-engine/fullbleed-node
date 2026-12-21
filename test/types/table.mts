import { renderTablePdf } from 'fullbleed';
import { prepareTable, type TableColumn } from 'fullbleed/table';

interface Receipt { order: string; price: number; active: boolean }
const rows: readonly Receipt[] = [{ order: '003', price: 16, active: true }];
const columns: TableColumn<Receipt>[] = ['order', { header: 'USD', value: row => row.price.toFixed(2) }];
const result = await renderTablePdf(rows, { columns, previewDpi: 72, paper: 'A4', orientation: 'landscape' });
result.pdf.readUint8(0);
prepareTable(rows, { columns: [{ key: 'active', align: 'center' }] });
prepareTable([['001', true, 42, null]], { columns: ['Code', 'Active', 'Count', 'Other'] });
// @ts-expect-error Unknown field
prepareTable(rows, { columns: ['billing'] });
// @ts-expect-error Callback cannot return HTML elements or promises
renderTablePdf(rows, { columns: [{ header: 'Hello', value: async () => 'async' }] });
// @ts-expect-error Select fields before exporting
renderTablePdf(rows, { title: 'Records' });

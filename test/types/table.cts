import { renderTablePdf } from 'fullbleed';
import { prepareTable } from 'fullbleed/table';

const rows = [{ amount: 4 }];
renderTablePdf(rows, { columns: ['amount'] });
prepareTable(rows, { columns: [{ header: 'Amount', value: r => r.amount.toFixed(2) }] });
// @ts-expect-error Invalid key
renderTablePdf(rows, { columns: ['customer'] });

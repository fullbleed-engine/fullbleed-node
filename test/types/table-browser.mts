import { prepareCsv, prepareTable } from 'fullbleed/table';
import { createRenderer } from 'fullbleed/browser';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });
const input = prepareTable([{ amount: 4 }], {
  columns: [{ header: 'Amount', align: 'right', value: row => row.amount.toFixed(2) }],
});
renderer.renderPdf({ ...input, maxPages: 4 });

renderer.renderPdf(prepareCsv('SKU,Note\n0007,OK', { columns: ['SKU'] }));

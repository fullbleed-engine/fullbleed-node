// SPDX-License-Identifier: MIT
import { writeFile } from 'node:fs/promises';
import * as XLSX from 'xlsx';

const { book_new, book_append_sheet, aoa_to_sheet, book_set_sheet_visibility } = XLSX.utils;
const book = book_new();
const clients = ['Pine & Co.', 'June Market', 'Oak Street', 'Summit', 'North Pier', 'Half Moon',
  'Park Supply', 'Alpine Goods', 'Sun House', 'Fable', 'Maple & Finch', 'West End', 'Elm Studio', 'Grove'];

const orders = [['Order', 'Customer', 'Dispatch', 'Units', 'Internal', 'Revenue']];
for (const [i, customer] of clients.entries()) {
  const units = [38, 64, 20, 71, 45, 36, 48, 82, 37, 24, 58, 19, 64, 40][i];
  orders.push([
    { t: 'n', v: 204 + i, z: '"DS-"0000' }, customer,
    { t: 'n', v: 46174 + i, z: 'mmm dd' }, units,
    'Internal note ' + i,
    { t: 'n', f: `D${i + 2}*24.5`, v: units * 24.5, z: '"$"#,##0.00' },
  ]);
}
const first = aoa_to_sheet(orders);
first['!cols'] = [14, 20, 15, 10, 16, 16].map((wch, i) => ({ wch, hidden: i === 4 }));
book_append_sheet(book, first, 'June orders');

const ledger = [['Batch', 'Site', 'Category', 'On hand', 'Received', 'Issued', 'Balance', 'Zone']];
for (let i = 0; i < 72; i++) {
  const opening = 50 + i, incoming = 9 + i % 8, issued = i % 30;
  ledger.push([`ST-${3100 + i}`, ['West', 'East', 'North'][i % 3],
    ['Paper', 'Ink', 'Stock', 'Frames'][i % 4], opening, incoming, issued, opening + incoming - issued, 'R' + (i % 6 + 1)]);
}
book_append_sheet(book, aoa_to_sheet(ledger), 'Warehouse');
book_append_sheet(book, aoa_to_sheet([['Note'], ['Draft records']]), 'Staff');
book_set_sheet_visibility(book, 2, 2);
await writeFile('example.xlsx', XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }));

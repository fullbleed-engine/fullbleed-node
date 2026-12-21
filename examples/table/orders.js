// SPDX-License-Identifier: MIT
import { prepareTable } from 'fullbleed/table';

// Fictional order lines. Keep item IDs as strings to preserve leading zeroes.
export const orders = [
  ['0017', 'Maple stand', 12, 550], ['0024', 'Linen apron', 8, 2100],
  ['0031', 'Oak tray', 24, 1250], ['0038', 'Clay mug', 6, 1600],
  ['0045', 'Serving board', 10, 2400], ['0052', 'Tea towel', 32, 875],
  ['0059', 'Maple spoon', 16, 700], ['0066', 'Bread bag', 4, 1100],
  ['0073', 'Coffee scoop', 28, 650], ['0080', 'Oak tongs', 9, 1200],
  ['0087', 'Clay bowl', 5, 2500], ['0094', 'Olive dish', 7, 1150],
  ['0101', 'Linen napkin', 36, 750], ['0108', 'Cork mat', 18, 625],
  ['0115', 'Salt cellar', 14, 1400], ['0122', 'Maple bowl', 22, 2700],
  ['0129', 'Glass pitcher', 3, 3200], ['0136', 'Bread knife', 11, 1875],
].map(([sku, product, units, cents]) => ({ sku, product, units, cents }));

export const money = value => '$' + value.toFixed(2);
export const amount = row => row.units * row.cents / 100;
export const columns = [
  { accessorKey: 'sku', header: 'Item' },
  { accessorKey: 'product', header: 'Product' },
  { accessorKey: 'units', header: 'Qty' },
  { id: 'total', accessorFn: amount, header: 'Value' },
];

// Allowlist printed fields. Neither cents nor the UI checkboxes are printed.
const printFields = new Map([
  ['sku', { key: 'sku', header: 'Item' }],
  ['product', { key: 'product', header: 'Product' }],
  ['units', { key: 'units', header: 'Qty', align: 'right' }],
  ['total', { header: 'Value', align: 'right', value: row => money(amount(row)) }],
]);

export function report(rows, columnIds) {
  const fields = columnIds.map(id => printFields.get(id)).filter(Boolean);
  if (!rows.length || !fields.length) return null;
  const count = rows.length + (rows.length === 1 ? ' line' : ' lines');
  const units = rows.reduce((sum, row) => sum + row.units, 0);
  return prepareTable(rows, {
    title: 'Dispatch sheet',
    subtitle: 'Harbor Supply Co.   /   ' + count + '   /   ' + units + ' units',
    columns: fields,
    theme: 'field',
    compact: true,
  });
}

// SPDX-License-Identifier: MIT
import { writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { orders, report } from './orders.js';

const input = report(orders, ['sku', 'product', 'units', 'total']);
const { pdf } = await renderPdf(input);
await writeFile('dispatch-sheet.pdf', pdf, { flag: 'wx' });
console.log('Saved dispatch-sheet.pdf');

// SPDX-License-Identifier: MIT
import { readCsv } from './csv-reader.mjs';
import { limit } from './certificate.mjs';

export const maxBytes = 256 * 1024;

export function loadRows(input, mode, header = true) {
  if (new TextEncoder().encode(input).length > maxBytes) throw new Error('Use a file up to 256 KiB.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) throw new Error('Add the people who should receive a certificate.');
  if (mode === 'lines') {
    if (text.includes('\t')) throw new Error('Choose Spreadsheet to separate pasted columns.');
    return { header: ['Name'], rows: text.split('\n').filter(s => s.trim()).map(name => [name]) };
  }
  if (mode !== 'table') throw new Error('Choose a list or a spreadsheet.');
  // The CSV reader always consumes a header. For a single headerless row, repeat
  // that row as a temporary header and discard those headings below.
  const rules = { bytes: maxBytes, columns: 50, rows: limit, characters: 4096 };
  let table;
  try {
    table = readCsv(text, 'auto', rules);
  } catch (e) {
    if (header || !e.message.startsWith('Include column headings')) throw e;
    table = readCsv(text.trimEnd() + '\n' + text, 'auto', { ...rules, bytes: maxBytes * 2 + 1 });
    table.rows = [];
  }
  if (!header) {
    table.rows.unshift(table.header);
    table.header = table.header.map((_, i) => 'Column ' + (i + 1));
  }
  return table;
}

export function selectRows(table, name, id) {
  const ok = n => Number.isInteger(n) && n >= 0 && n < table.header.length;
  if (!ok(name) || (id !== -1 && !ok(id))) throw new Error('Choose a valid column.');
  if (id === name) throw new Error('Choose a different column for the reference or select None.');
  return table.rows.map(row => ({ name: row[name], id: id === -1 ? '' : row[id] }));
}

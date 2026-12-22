// SPDX-License-Identifier: MIT
import { prepareTable } from './table.cjs';
import { readCsv } from './csv-reader.mjs';
export { prepareTable };

/** Prepare a printable table from delimited text without interpreting cell contents. */
export function prepareCsv(source, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Pass CSV options as an object.');
  }
  const { delimiter = 'auto', columns, ...layout } = options;
  const { header, rows } = readCsv(source, delimiter, {
    bytes: 4_000_000, columns: 64, rows: 10_000, characters: 480,
  });
  if (header.some(name => !name.trim()) || new Set(header).size !== header.length) {
    throw new TypeError('Use unique, nonempty CSV headings.');
  }
  if (!Object.hasOwn(options, 'columns')) return prepareTable(rows, { ...layout, columns: header });
  // Resolve by exact name before layout. A changed schema must never expose a
  // different column, and an empty selection must never mean "print everything".
  if (!Array.isArray(columns) || !columns.length || columns.length > header.length ||
      new Set(columns).size !== columns.length) {
    throw new TypeError('Select one or more distinct CSV columns present in the header.');
  }
  const indices = Array.from(columns, (name, i) => {
    const index = header.indexOf(name);
    if (index < 0) throw new TypeError(`Selected column ${i + 1} is missing from the CSV header.`);
    return index;
  });
  return prepareTable(rows.map(row => indices.map(i => row[i])), { ...layout, columns });
}

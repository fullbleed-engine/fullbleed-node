// SPDX-License-Identifier: MIT
const separators = { comma: ',', semicolon: ';', tab: '\t' };

function detect(source) {
  const counts = new Map(Object.values(separators).map(s => [s, 0]));
  let quoted = false;
  for (const ch of source.replace(/^\n+/, '')) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '\n') break;
    if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
  }
  const [[first, highest], [, second]] = [...counts].sort((a, b) => b[1] - a[1]);
  if (highest && highest === second) throw new Error('Choose a separator to read this header.');
  return first;
}

// Keep parsing separate from layout. The live editor has smaller limits than a batch export.
export function readCsv(input, mode, { bytes, columns, rows: maxRows, characters }) {
  if (typeof input !== 'string') throw new TypeError('Supply CSV as UTF-8 text.');
  if (input.length > bytes || new TextEncoder().encode(input).length > bytes) {
    throw new Error(`Choose up to ${bytes} bytes of UTF-8 text.`);
  }
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(source)) throw new Error('Use a plain UTF-8 CSV or TSV file.');
  if (typeof mode !== 'string' || (mode !== 'auto' && !Object.hasOwn(separators, mode))) {
    throw new Error('Choose a separator of auto, comma, semicolon or tab.');
  }
  const sep = mode === 'auto' ? detect(source) : separators[mode];
  const records = [];
  let row = [], field = '', quoted = false, closed = false;
  function addField() {
    if (row.length >= columns) throw new Error(`Choose up to ${columns} columns.`);
    row.push(field);
    field = '';
    closed = false;
  }
  function addRow() {
    if (!row.length && !field && !closed) return; // Ignore physical blank lines only.
    addField();
    if (records.length > maxRows) throw new Error(`Choose up to ${maxRows} data rows.`);
    if (records.length && row.length !== records[0].length) {
      throw new Error('Record ' + (records.length + 1) + ' has ' + row.length +
        ' fields. Expected ' + records[0].length + '. Check the separator and quotes.');
    }
    records.push(row);
    row = [];
  }
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (source[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === sep) addField();
    else if (ch === '\n') addRow();
    else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed || ch === '"') throw new Error('Check quotes in record ' + (records.length + 1) + '.');
    else field += ch;
    if (field.length > characters) throw new Error(`Use at most ${characters} characters per cell.`);
  }
  if (quoted) throw new Error('Close the quoted field in record ' + (records.length + 1) + '.');
  addRow();
  if (records.length < 2) throw new Error('Include column headings and at least one row of data.');
  const [header, ...rows] = records;
  return { header, rows, separator: Object.keys(separators).find(key => separators[key] === sep) };
}

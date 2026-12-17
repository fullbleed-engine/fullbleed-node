// SPDX-License-Identifier: MIT
// Pure data and layout code shared by the browser and the downloaded Node project.
export const maxBytes = 1024 * 1024;
const separators = { comma: ',', semicolon: ';', tab: '\t' };

function detect(source) {
  const counts = new Map(Object.values(separators).map(s => [s, 0]));
  let quoted = false;
  for (const ch of source) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '\n') break;
    if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
  }
  const [[first, highest], [, second]] = [...counts].sort((a, b) => b[1] - a[1]);
  if (highest && highest === second) throw new Error('Choose a separator to read this header.');
  return first;
}

export function parseTable(input, mode = 'auto') {
  if (input.length > maxBytes || new TextEncoder().encode(input).length > maxBytes) {
    throw new Error('Choose up to 1 MiB of UTF-8 text.');
  }
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(source)) throw new Error('Use a plain UTF-8 CSV or TSV file.');
  const sep = mode === 'auto' ? detect(source) : separators[mode];
  if (!Object.values(separators).includes(sep)) throw new Error('Choose a separator.');
  const records = [];
  let row = [], field = '', quoted = false, closed = false;
  function addField() {
    if (row.length >= 16) throw new Error('Choose up to 16 columns.');
    row.push(field);
    field = '';
    closed = false;
  }
  function addRow() {
    if (!row.length && !field && !closed) return; // Ignore physical blank lines only.
    addField();
    if (records.length > 200) throw new Error('Choose up to 200 data rows.');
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
    if (field.length > 240) throw new Error('Use at most 240 characters per cell.');
  }
  if (quoted) throw new Error('Close the quoted field in record ' + (records.length + 1) + '.');
  addRow();
  if (records.length < 2) throw new Error('Include column headings and at least one row of data.');
  const [header, ...rows] = records;
  return { header, rows, separator: Object.keys(separators).find(key => separators[key] === sep) };
}

// Apply the projection before preparing any browser output, including the project.
export function selectColumns(table, columns, title, capacity) {
  if (!columns.length) throw new Error('Select at least one column to print.');
  const pick = row => columns.map(i => row[i]);
  return { title: title.trim(), header: pick(table.header), rows: table.rows.map(pick), capacity };
}

// Never fall back to positional matching when the next export changes its schema.
export function replaceRows(data, table) {
  const unique = header => header.every(name => name.trim()) && new Set(header).size === header.length;
  const columns = data.header.map(name => table.header.indexOf(name));
  if (!unique(data.header) || !unique(table.header) || columns.includes(-1)) {
    throw new Error('Use unique, nonempty headings and include every printed column.');
  }
  return selectColumns(table, columns, data.title, data.capacity);
}

const themes = {
  grove: ['#143d33', '#a53d1f', '#eaf1eb', '#9eb6a6', '"DM Serif Display"'],
  coast: ['#142e56', '#1c55be', '#edf3fe', '#a4b9dc', 'Inter'],
  ink: ['#191919', '#191919', '#ffffff', '#b9b9b9', 'Inter'],
};

export function layout({ paper, orientation, theme, compact }, count) {
  const landscape = orientation === 'landscape' || (orientation === 'auto' && count > 5);
  const size = paper === 'letter' ? [612, 792] : [595.276, 841.89];
  const [w, h] = landscape ? size.reverse() : size;
  const [ink, accent, stripe, rule, display] = themes[theme];
  const css = `@page {
  size: ${w}pt ${h}pt; margin: 32pt 34pt 39pt;
  @bottom-left { content: "${count} ${count === 1 ? 'column' : 'columns'}"; font-family: Inter; font-size: 8pt; color: ${ink}; }
  @bottom-right { content: counter(page) "   /   " counter(pages); font-family: Inter; font-size: 8pt; color: ${ink}; }
}
* { margin: 0; padding: 0; border: 0; }
body { font-family: Inter; font-size: ${compact ? 8.5 : 10}pt; color: ${ink}; }
.next { break-before: page; }
p { border-top: 3pt solid ${ink}; padding-top: 11pt; font-size: 8pt; font-weight: 700;
    color: ${accent}; letter-spacing: 1.3pt; margin-bottom: 10pt; }
h1 { font-family: ${display}; font-weight: ${display === 'Inter' ? 700 : 400}; font-size: 30pt;
     line-height: 35pt; overflow-wrap: anywhere; margin-bottom: 17pt; }
table { width: 100%; table-layout: fixed; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: ${compact ? '4pt 5pt' : '7pt 8pt'}; vertical-align: top;
         text-align: left; line-height: ${compact ? 11 : 13}pt; overflow-wrap: anywhere; }
th { background: ${ink}; color: white; font-weight: 700; }
td { border-bottom: 0.4pt solid ${rule}; }
td:first-child { font-weight: 700; color: ${accent}; }
tbody tr:nth-child(even) td { background: ${stripe}; }
`;
  return { css, landscape, capacity: landscape ? 7 : 5 };
}

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>');
}

export function report({ header, rows, title, capacity }) {
  if (![5, 7].includes(capacity) || !Array.isArray(header) || header.length < 1 || header.length > 16 ||
      !Array.isArray(rows) || !rows.length || rows.length > 200 || typeof title !== 'string' || title.length > 80 ||
      [header, ...rows].some(row => !Array.isArray(row) || row.length !== header.length ||
        row.some(v => typeof v !== 'string' || v.length > 240 || v.split('\n').length > 12))) {
    throw new Error('Check the table dimensions and keep each cell to 240 characters and 12 lines.');
  }
  if (header.some(v => v.length > 60 || v.split('\n').length > 3)) {
    throw new Error('Use up to 60 characters and three lines per printed heading.');
  }
  const sets = Math.max(1, Math.ceil((header.length - 1) / (capacity - 1)));
  let html = '<!doctype html><html><body>';
  for (let i = 0; i < sets; i++) {
    const start = 1 + i * (capacity - 1);
    function line(row, tag) {
      const cells = [row[0], ...row.slice(start, start + capacity - 1)];
      return '<tr>' + cells.map(v => '<' + tag + '>' + escape(v) + '</' + tag + '>').join('') + '</tr>';
    }
    html += i ? '<div class="next">' : '<div>';
    html += '<p>' + rows.length + (rows.length === 1 ? ' ROW' : ' ROWS');
    if (sets > 1) html += '   /   SECTION ' + (i + 1) + ' OF ' + sets;
    html += '</p>';
    if (title) html += '<h1>' + escape(title) + '</h1>';
    html += '<table><thead>' + line(header, 'th') + '</thead><tbody>';
    html += rows.map(row => line(row, 'td')).join('');
    html += '</tbody></table></div>';
  }
  return html + '</body></html>';
}

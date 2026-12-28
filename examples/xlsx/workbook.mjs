// SPDX-License-Identifier: MIT
// Worksheet data only. The browser worker and the Node script use the same reader.
export const maxBytes = 5 * 1024 * 1024;
const invalid = 'Choose a small, unencrypted .xlsx workbook.';
const check = (ok, message = invalid) => { if (!ok) throw new Error(message); };

// Reject oversized containers before parsing. This is a limit for the example,
// not an isolation boundary. Use only workbooks from sources you trust.
function checkArchive(bytes) {
  check(bytes instanceof Uint8Array && bytes.length <= maxBytes && bytes.length >= 22);
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => data.getUint16(i, true);
  const u32 = i => data.getUint32(i, true);
  const end = bytes.length - 22;
  check(u32(0) === 0x04034b50 && u32(end) === 0x06054b50 && !u16(end + 20));
  const count = u16(end + 10);
  check(count > 0 && count <= 512 && !u32(end + 4) && count === u16(end + 8));
  let index = u32(end + 16), size = 0;
  check(index + u32(end + 12) === end);
  const names = new Set();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    check(index + 46 <= end && u32(index) === 0x02014b50 && !(u16(index + 8) & 1));
    const length = u16(index + 28);
    const next = index + 46 + length + u16(index + 30) + u16(index + 32);
    check(next <= end);
    const name = decoder.decode(bytes.subarray(index + 46, index + 46 + length));
    check(!names.has(name) && !/vbaproject\.bin$/i.test(name));
    names.add(name);
    size += u32(index + 24);
    check(size <= 20 * 1024 * 1024, 'Choose a workbook under 20 MB unpacked.');
    index = next;
  }
  check(index === end && names.has('xl/workbook.xml') && names.has('[Content_Types].xml'));
}

function displayed(cell) {
  if (!cell) return null;
  const formula = cell.f != null || cell.F != null;
  if (formula && (cell.v == null || cell.t === 'z')) return { missing: true };
  if (cell.t === 'z' || cell.v == null) return null;
  const text = String(cell.w ?? cell.v);
  if (!text.trim()) return null;
  return { text, numeric: cell.t === 'n', formula };
}

export function readWorkbook(XLSX, bytes) {
  checkArchive(bytes);
  let book;
  try {
    book = XLSX.read(bytes, {
      type: 'array', cellStyles: true, cellText: true, cellFormula: true,
      sheetStubs: true, cellHTML: false, bookVBA: false, bookDeps: false,
    });
  } catch { throw new Error(invalid); }
  const { encode_col: letter, decode_range: range } = XLSX.utils;
  const sheets = [];
  let cells = 0;
  check(book.SheetNames.length <= 24, 'Choose a workbook with up to 24 sheets.');
  for (const [i, name] of book.SheetNames.entries()) {
    if (book.Workbook?.Sheets?.[i]?.Hidden) continue;
    const source = book.Sheets[name];
    if (!source?.['!ref'] || source['!type']) continue;
    const { s, e } = range(source['!ref']);
    cells += (e.r - s.r + 1) * (e.c - s.c + 1);
    check(e.r >= s.r && e.c >= s.c && e.r < 1048576 && e.c < 16384 &&
      e.c - s.c < 128 && e.r - s.r < 5000 && cells <= 100000,
      'Use up to 5,000 rows and 128 columns per sheet, with 100,000 cells across visible sheets.');
    const columns = [];
    for (let c = s.c; c <= e.c; c++) {
      const props = source['!cols']?.[c];
      if (!props?.hidden && props?.width !== 0) columns.push({ letter: letter(c), index: c });
    }
    const rows = [];
    for (let r = s.r; r <= e.r; r++) {
      const props = source['!rows']?.[r];
      if (props?.hidden || props?.hpt === 0 || props?.hpx === 0) continue;
      const values = columns.map(c => displayed(source[c.letter + (r + 1)]));
      if (values.some(Boolean)) rows.push({ number: r + 1, values });
    }
    if (rows.length > 1 && columns.length) {
      sheets.push({ name, columns, rows, merges: source['!merges'] ?? [] });
    }
  }
  check(sheets.length, 'No visible table found. Include a heading row and at least one row of values.');
  return sheets;
}

// Hold both the address and the displayed header to catch a replaced or moved field.
export function fields(sheet, header) {
  const row = sheet.rows.find(r => r.number === header);
  check(row, 'Choose a visible row with headings.');
  return sheet.columns.flatMap((c, i) => {
    const value = row.values[i];
    if (!value && !sheet.rows.some(r => r.number > header && r.values[i])) return [];
    return [{ letter: c.letter, header: value?.text ?? '' }];
  });
}

export function selectTable(sheet, selection) {
  const { header, columns } = selection;
  check(sheet && sheet.name === selection.sheet, 'The selected worksheet is missing or hidden.');
  check(columns.length && columns.length <= 64, 'Select 1 to 64 columns.');
  const current = fields(sheet, header);
  const indices = columns.map(c => {
    const match = current.find(v => v.letter === c.letter);
    check(match && match.header === c.header,
      `Column ${c.letter} changed or is hidden. Review the headings and select the columns again.`);
    return sheet.columns.findIndex(v => v.letter === c.letter);
  });
  check(new Set(indices).size === columns.length, 'Select each column once.');
  const numbers = indices.map(i => sheet.columns[i].index);
  check(!sheet.merges.some(({ s, e }) => e.r >= header - 1 && numbers.some(c => c >= s.c && c <= e.c)),
    'Merged cells overlap this table. Choose headings below the merge or unmerge the cells.');
  const numeric = columns.map(() => true);
  let formulas = 0;
  const rows = [];
  for (const row of sheet.rows) {
    if (row.number < header) continue;
    const values = indices.map((i, j) => {
      const cell = row.values[i];
      check(!cell?.missing, `${columns[j].letter}${row.number} has no saved formula result. Recalculate and save the workbook first.`);
      if (cell?.formula) formulas++;
      if (cell && !cell.numeric && row.number !== header) numeric[j] = false;
      return cell?.text ?? '';
    });
    if (row.number !== header && values.some(Boolean)) rows.push(values);
  }
  check(rows.length, 'No values below this header. Choose an earlier header row or another column.');
  check(rows.length <= 500 && rows.length * columns.length <= 5000,
    'Print up to 500 rows and 5,000 selected cells. Use a smaller sheet or fewer columns.');
  return { rows, numeric, formulas };
}

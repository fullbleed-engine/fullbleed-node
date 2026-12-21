// SPDX-License-Identifier: MIT
'use strict';

// This authoring step runs before the worker. Limit intermediate strings as
// well as the final document, and never enumerate a record's other fields.
const maxBytes = 4_000_000;
const palettes = {
  field: ['#123e36', '#126654', '#edf5f0', '#ccddd4', 'DM Serif Display'],
  studio: ['#222843', '#4d4199', '#f2f1fa', '#d8d8e9', 'Inter'],
  ink: ['#161616', '#191919', '#f5f5f5', '#d8d8d8', 'Inter'],
};
const tableOptions = ['columns', 'title', 'subtitle', 'theme', 'compact', 'paper',
  'orientation', 'columnsPerPage', 'repeatColumns', 'css'];

function check(ok, message) {
  if (!ok) throw new TypeError(message);
}
function keys(object, allowed, name) {
  check(object && typeof object === 'object' && !Array.isArray(object), `Expected a ${name} object.`);
  for (const key of Object.keys(object)) check(allowed.includes(key), `Unknown ${name} option: ${key}.`);
}

function escape(value, label, limit, lines) {
  check(typeof value === 'string' && value.length <= limit &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\p{Cs}]/u.test(value),
    `${label} must be plain text up to ${limit} characters.`);
  const text = value.replace(/\r\n?/g, '\n');
  check(text.split('\n').length <= lines, `${label} exceeds ${lines} lines.`);
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>');
}

function column(spec, index, matrix) {
  const label = `Column ${index + 1}`;
  if (typeof spec === 'string') spec = matrix ? { header: spec } : { key: spec };
  keys(spec, matrix ? ['header', 'align'] : ['key', 'header', 'align', 'value'], label);
  const { key, value, header = key, align = 'left' } = spec;
  check(typeof header === 'string' && header.trim(), `${label} needs a heading.`);
  check(['left', 'center', 'right'].includes(align), `${label} has an invalid alignment.`);
  let read;
  if (matrix) {
    read = row => row[index];
  } else if (Object.hasOwn(spec, 'value')) {
    check(!Object.hasOwn(spec, 'key') && typeof value === 'function', `${label} needs either a key or a value function.`);
    read = value;
  } else {
    check(typeof key === 'string' && key.length, `${label} needs a key or value function.`);
    read = (row, i) => {
      check(Object.hasOwn(row, key), `Row ${i + 1} is missing column ${index + 1}.`);
      return row[key];
    };
  }
  return { read, header: escape(header, label, 80, 3),
    classes: `fb-col-${index + 1} fb-${align}` };
}

function stylesheet({ theme, compact, paper, orientation, css }, count) {
  const [ink, accent, shade, rule, display] = palettes[theme];
  const [w, h] = paper === 'Letter' ? [612, 792] : [595.276, 841.89];
  const size = orientation === 'landscape' ? `${h}pt ${w}pt` : `${w}pt ${h}pt`;
  return `@page {
  size: ${size}; margin: 34pt 34pt 41pt;
  @bottom-left { content: "${count} ${count === 1 ? 'row' : 'rows'}"; font: 8pt Inter; color: ${ink}; }
  @bottom-right { content: counter(page) "   /   " counter(pages); font: 8pt Inter; color: ${ink}; }
}
* { margin: 0; padding: 0; border: 0; }
body { color: ${ink}; font-family: Inter; font-size: ${compact ? 8 : 10}pt; }
.fb-next { break-before: page; }
.fb-heading { border-top: 3pt solid ${accent}; padding: 12pt 0 16pt; overflow-wrap: anywhere; break-after: avoid; }
.fb-section { color: ${accent}; font-size: 8pt; font-weight: 700; letter-spacing: 1pt; margin-bottom: 7pt; }
.fb-title { font-family: ${display}; font-weight: ${display === 'Inter' ? 700 : 400}; font-size: 27pt; line-height: 32pt; }
.fb-subtitle { margin-top: 6pt; font-size: 10pt; line-height: 14pt; }
.fb-table { width: 100%; table-layout: fixed; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { vertical-align: top; line-height: ${compact ? 11 : 14}pt; padding: ${compact ? '4pt 5pt' : '6pt 7pt'}; overflow-wrap: anywhere; }
th { color: white; background: ${ink}; font-weight: 700; }
td { border-bottom: .5pt solid ${rule}; }
tbody tr:nth-child(even) td { background: ${shade}; }
td.fb-col-1 { color: ${accent}; font-weight: 700; }
.fb-right { text-align: right; }
.fb-left { text-align: left; }
.fb-center { text-align: center; }
${css}`;
}

function prepareTable(rows, options) {
  keys(options, tableOptions, 'table');
  const { columns, title = '', subtitle = '', paper = 'A4', orientation = 'portrait',
    theme = 'field', compact = false, css = '',
    columnsPerPage = orientation === 'landscape' ? 7 : 5, repeatColumns = 1 } = options;
  check(Array.isArray(rows) && rows.length && rows.length <= 10_000, 'Provide 1 to 10,000 rows.');
  check(Array.isArray(columns) && columns.length && columns.length <= 64, 'Select 1 to 64 columns.');
  check(['A4', 'Letter'].includes(paper), 'Choose A4 or Letter paper.');
  check(['portrait', 'landscape'].includes(orientation), 'Choose portrait or landscape.');
  check(typeof theme === 'string' && Object.hasOwn(palettes, theme), 'Choose field, studio or ink.');
  check(typeof compact === 'boolean', 'compact must be a boolean.');
  check(typeof css === 'string' && css.length <= maxBytes, 'css must be a print stylesheet.');
  check(Number.isInteger(columnsPerPage) && columnsPerPage >= 2 && columnsPerPage <= 8,
    'columnsPerPage must be an integer from 2 to 8.');
  check(Number.isInteger(repeatColumns) && repeatColumns >= 0 && repeatColumns < columnsPerPage &&
    repeatColumns <= columns.length, 'Use fewer repeated columns than columnsPerPage and no more than the selected columns.');

  const matrix = Array.isArray(rows[0]);
  const fields = Array.from(columns, (spec, index) => column(spec, index, matrix));
  const heading = escape(title, 'Title', 120, 3);
  const note = escape(subtitle, 'Subtitle', 240, 4);
  const style = stylesheet({ theme, compact, paper, orientation, css }, rows.length);
  const step = columnsPerPage - repeatColumns;
  const sections = Math.max(1, Math.ceil((fields.length - repeatColumns) / step));
  const encoder = new TextEncoder();
  let remaining = maxBytes - encoder.encode(style).length;
  const parts = [];
  function append(chunk) {
    remaining -= encoder.encode(chunk).length;
    check(remaining >= 0, 'Table HTML and CSS exceed 4,000,000 UTF-8 bytes. Print fewer rows or columns.');
    parts.push(chunk);
  }

  // Evaluate once per selected cell. Repeated columns must use
  // the very same text, even with an expensive or stateful formatter.
  const first = [];
  append('<!doctype html><html><body>');
  for (let group = 0; group < sections; group++) {
    const start = repeatColumns + group * step;
    const end = Math.min(start + step, fields.length);
    const indices = Array.from({ length: repeatColumns + end - start },
      (_, i) => i < repeatColumns ? i : start + i - repeatColumns);
    append(group ? '<div class="fb-next">' : '<div>');
    if (title || subtitle || sections > 1) {
      append('<div class="fb-heading">');
      if (sections > 1) append(`<p class="fb-section">SECTION ${group + 1} OF ${sections}</p>`);
      if (title) append(`<h1 class="fb-title">${heading}</h1>`);
      if (subtitle) append(`<p class="fb-subtitle">${note}</p>`);
      append('</div>');
    }
    append('<table class="fb-table"><thead><tr>');
    for (const i of indices) append(`<th scope="col" class="${fields[i].classes}">${fields[i].header}</th>`);
    append('</tr></thead><tbody>');
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      if (!group) {
        check(matrix ? Array.isArray(row) && row.length === fields.length :
          row !== null && typeof row === 'object' && !Array.isArray(row),
          `Row ${j + 1} must be ${matrix ? 'an array matching the column count' : 'a record'}.`);
        if (sections > 1) first.push([]);
      }
      let line = '<tr>';
      for (const i of indices) {
        if (group && i < repeatColumns) {
          line += first[j][i];
          continue;
        }
        const field = fields[i];
        const raw = field.read(row, j);
        const label = `Row ${j + 1}, column ${i + 1}`;
        check(raw === null || typeof raw === 'boolean' || typeof raw === 'string' || Number.isFinite(raw),
          `${label} must be text, a finite number, a boolean or null.`);
        const content = escape(raw === null ? '' : String(raw), label, 480, 12);
        const cell = `<td class="${field.classes}">${content}</td>`;
        if (sections > 1 && i < repeatColumns) first[j].push(cell);
        line += cell;
      }
      append(line + '</tr>');
    }
    append('</tbody></table></div>');
  }
  append('</body></html>');
  return { html: parts.join(''), css: style, defaultStyles: false };
}

exports.prepareTable = prepareTable;

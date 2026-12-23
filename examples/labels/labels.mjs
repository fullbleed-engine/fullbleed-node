// SPDX-License-Identifier: MIT
import { readCsv } from './csv-reader.mjs';
import widths from './widths.mjs';

export const maxBytes = 1048576;
export const maxLabels = 400;
const mm = 72 / 25.4;
export const stocks = {
  letter: { width: 612, height: 792, label: 189, pitch: 198, step: 72, rows: 10 },
  a4: { width: 210 * mm, height: 297 * mm, label: 63.5 * mm, pitch: 66 * mm, step: 38.1 * mm, rows: 7 },
};
export function parse(text) {
  const { header, rows } = readCsv(text, 'auto', { bytes: maxBytes, columns: 64, rows: maxLabels, characters: 2000 });
  const fields = header.map(x => x.trim());
  if (fields.some(x => !x || x.length > 80 || /[{}\r\n\t]/.test(x)) || new Set(fields).size !== fields.length) {
    throw new Error('Give each column a unique heading of 1–80 characters, without braces or line breaks.');
  }
  return { fields, rows };
}

// Only auto-select familiar address fields. Never print extra columns by position.
export function suggest(fields) {
  function column(...aliases) {
    for (const key of aliases) {
      const found = fields.find(x => x.toLowerCase().replace(/[ _.-]/g, '') === key);
      if (found) return '{{' + found + '}}';
    }
    return '';
  }
  const join = (...items) => items.filter(Boolean).join(' ');
  const name = column('name','fullname','recipient','contact','addressee') ||
    join(column('firstname','givenname','first'), column('lastname','surname','last'));
  const city = column('city','town','locality');
  const region = column('state','region','province');
  const postal = column('zip','zipcode','postalcode','postcode');
  return [
    name,
    column('company','organization','organisation','business'),
    column('address','address1','addressline1','street','streetaddress','line1'),
    column('address2','addressline2','line2','unit','apartment','suite'),
    join(city && region ? city + ',' : city, region, postal),
    column('country'),
  ].filter(Boolean).join('\n');
}

export function merge(table, template) {
  const {fields, rows} = table;
  if (typeof template !== 'string' || template.length > 1000) throw new Error('Keep the layout under 1,000 characters.');
  let hasField = false;
  const lines = template.replace(/\r\n?/g, '\n').split('\n').map(line => {
    const parts = line.split(/(\{\{[^{}\n]*\}\})/);
    return parts.map((s, n) => {
      if (!(n % 2)) {
        if (/[{}]/.test(s)) throw new Error('Use double braces around each column heading.');
        return s;
      }
      const key = s.slice(2, -2).trim();
      const i = fields.indexOf(key);
      if (i < 0) throw new Error('No column named “' + key + '”. Insert a heading from the list.');
      hasField = true;
      return i;
    });
  });
  if (!hasField) throw new Error('Insert a column from your list into the label layout.');
  return rows.map((row, i) => {
    const result = [];
    let populated = false;
    for (const parts of lines) {
      const values = parts.filter(s => Number.isInteger(s)).map(k => row[k].trim());
      if (values.length && !values.some(Boolean)) continue;
      if (values.some(Boolean)) populated = true;
      const text = parts.map(s => typeof s === 'number' ? row[s] : s).join('');
      for (let line of text.split('\n')) {
        line = line.normalize('NFC').trim().replace(/[ \t\u00a0]+/g, ' ');
        if (values.includes('')) line = line.replace(/^,\s*|,\s*$/g, '').replace(/\s+,/g, ',');
        if (line) result.push(line);
      }
    }
    if (!populated || !result.length) throw new Error(`Row ${i+1} has no data for this layout. Check its columns.`);
    return result;
  });
}

function number(n, min, max, name, integer = false) {
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new Error(`${name} must be ${integer ? 'a whole number ' : ''}from ${min} to ${max}.`);
  }
  return n;
}

export function geometry({stock, start, copies, x, y, style}) {
  if (!Object.hasOwn(stocks, stock) || !['editorial','classic','plain'].includes(style)) {
    throw new Error('Choose a sheet and a label style.');
  }
  const s = stocks[stock];
  const count = s.rows * 3;
  number(start, 1, count, 'First label', true);
  number(copies, 1, count, 'Copies', true);
  const left = (s.width - 2*s.pitch - s.label)/2 + number(x, -2, 2, 'Horizontal shift')*mm;
  const top = (s.height - s.rows*s.step)/2 + number(y, -2, 2, 'Vertical shift')*mm;
  return { ...s, count, left, top };
}

// Fit to the advances of the bundled faces, reserving room for shaping and edge ink.
function typeSize(text, font, room, desired, row, line) {
  let em = 0;
  for (const char of text) {
    const point = char.codePointAt(0);
    const width = widths[font][point];
    if (width === undefined || point < 32 || (point >= 0x7f && point < 0xa0) ||
        /[\p{Cf}\p{Mn}\p{Me}\p{Zl}\p{Zp}]/u.test(char)) {
      throw new Error(`Row ${row}, line ${line} has an unsupported character (U+${point.toString(16).toUpperCase()}). Use supported text or change the style.`);
    }
    em += width / 10000;
  }
  const size = Math.min(desired, Math.floor((room - 3) * 0.97 / em * 10) / 10);
  if (size < 8) throw new Error(`Row ${row}, line ${line} is too wide for 8 pt. Split the line or shorten the address.`);
  return size;
}

export function plan(data) {
  const sheet = geometry(data);
  const {style, copies, start, addresses} = data;
  if (!Array.isArray(addresses) || !addresses.length || addresses.length*copies > maxLabels) {
    throw new Error(`Choose 1–${maxLabels} labels including copies.`);
  }
  const pages = [[]];
  const ruled = style === 'editorial';
  const inset = ruled ? 17 : 10;
  const room = sheet.label - inset - 9;
  const maxLines = sheet.rows === 10 ? 5 : 7;
  let n = start-1;
  for (const [row, addr] of addresses.entries()) {
    if (!Array.isArray(addr) || !addr.length || addr.length > maxLines) {
      throw new Error(`Row ${row+1} needs 1–${maxLines} nonempty lines on this sheet. Adjust the layout.`);
    }
    const step = Math.min(13.5, (sheet.step-15) / addr.length);
    const extra = style === 'plain' ? 0 : 1.5;
    const height = step*addr.length + extra;
    const lines = addr.map((text,i) => {
      if (typeof text !== 'string' || !text.trim() || /[\r\n\t]/.test(text)) throw new Error(`Check row ${row+1}, line ${i+1}.`);
      const special = !i && style !== 'plain';
      const font = special ? 'serif' : 'sans';
      const target = Math.min(special ? 12 : 10, step * (special ? 0.99 : 0.86));
      const size = typeSize(text,font,room,target,row+1,i+1);
      return { text, font, size, top: i*step + (i ? extra : 0), accent: special && ruled };
    });
    for (let c=0; c<copies; c++,n++) {
      const slot = n % sheet.count;
      if (!slot && n) pages.push([]);
      const x = sheet.left + (slot % 3)*sheet.pitch;
      const y = sheet.top + Math.floor(slot/3)*sheet.step + (sheet.step-height)/2;
      pages.at(-1).push({ x, y, lines, height, inset, ruled, room, slot });
    }
  }
  return {pages, sheet};
}

const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const pt = n => Number(n.toFixed(5))+'pt';
function position(x, y) {
  return `left:${pt(x)};top:${pt(y)}`;
}
export function documentFor({ pages, sheet }, proof = false) {
  const css = `@page { size: ${pt(sheet.width)} ${pt(sheet.height)}; margin: 0; }
    body { margin:0; padding:0; color:#192427; font-family:Inter; }
    .sheet { position:relative; width:${pt(sheet.width-1)}; height:${pt(sheet.height-1)}; }
    .sheet + .sheet { break-before:page; }
    .line, .rule, .outline { position:absolute; }
    .line { white-space:pre; line-height:1; }
    .serif { font-family:"DM Serif Display"; }
    .accent { color:#164c42; }
    .rule { width:1.8pt; background:#c25431; }
    .outline { border:0.5pt solid #8e9999; box-sizing:border-box; }`;
  function sheetHtml(labels) {
    const marks = proof ? Array.from({length:sheet.count}, (_,n) => {
      const loc = position(sheet.left + n%3*sheet.pitch, sheet.top + Math.floor(n/3)*sheet.step);
      return `<div class="outline" style="${loc};width:${pt(sheet.label)};height:${pt(sheet.step)}"></div>`;
    }).join('') : '';
    const content = labels.map(d => {
      const rule = d.ruled ? `<div class="rule" style="${position(d.x+9,d.y+1)};height:${pt(d.height-3)}"></div>` : '';
      return rule + d.lines.map(l => {
        const cls = 'line '+l.font+(l.accent ? ' accent' : '');
        return `<div class="${cls}" style="${position(d.x+d.inset,d.y+l.top)};width:${pt(d.room)};font-size:${pt(l.size)}">${escape(l.text)}</div>`;
      }).join('');
    }).join('');
    return '<div class="sheet">'+marks+content+'</div>';
  }
  return { html:(proof ? pages.slice(0,1) : pages).map(sheetHtml).join(''), css };
}

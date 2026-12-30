// SPDX-License-Identifier: MIT
import { openArchive } from './archive.mjs';
import { all, child, val, xml } from './xml.mjs';
import { pictures } from './pictures.mjs';

const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const enabled = (p, key) => child(p, key) && !['0', 'false', 'off'].includes(val(p, key));
const styleKey = name => (name || '').toLowerCase().replace(/[\s_-]/g, '');
const revisions = 'Tracked changes use the inserted text. Check the result against the accepted draft.';
const omitted = 'Check the source for unsupported objects such as equations, text boxes or embedded files.';
const notes = 'Notes, comments, headers and footers are left out.';

function paragraphStyles(sheet) {
  const styles = new Map(all(sheet, 'w:style').map(s => [s.attrs['w:styleId'], s]));
  return p => {
    const props = child(p, 'w:pPr');
    let key = val(props, 'w:pStyle');
    const names = new Set(), layers = [props];
    for (let i = 0; key && i < 12; i++) {
      names.add(styleKey(key));
      const style = styles.get(key);
      if (!style) break;
      const name = val(style, 'w:name');
      if (name) names.add(styleKey(name));
      layers.push(child(style, 'w:pPr'));
      key = val(style, 'w:basedOn');
    }
    const property = name => layers.map(n => child(n, 'w:' + name)).find(Boolean);
    const heading = [...names].find(n => /^heading[1-9]$/.test(n));
    const level = heading ? Number(heading.at(-1)) - 1 : Number(property('outlineLvl')?.attrs['w:val']);
    const tag = names.has('title') ? 'h1' : level >= 0 && level < 9 ? 'h' + Math.min(level + 2, 6) :
      names.has('quote') || names.has('intensequote') ? 'blockquote' : 'p';
    const kind = names.has('subtitle') ? 'subtitle' : names.has('caption') ? 'caption' : '';
    const align = property('jc')?.attrs['w:val'];
    const alignment = ['center', 'right'].includes(align) ? align : '';
    return { tag, classes: [kind, alignment].filter(Boolean), list: property('numPr'),
      page: layers.some(l => enabled(l, 'w:pageBreakBefore')) };
  };
}

function listLabels(numbers, notices) {
  const defs = new Map(all(numbers, 'w:abstractNum').map(n => [n.attrs['w:abstractNumId'], n]));
  const lists = new Map(all(numbers, 'w:num').map(n => [n.attrs['w:numId'], n]));
  const counters = new Map();
  return list => {
    const id = val(list, 'w:numId');
    if (!id || id === '0') return '';
    const level = val(list, 'w:ilvl') || '0';
    const num = lists.get(id), def = defs.get(val(num, 'w:abstractNumId'));
    const rule = all(def, 'w:lvl').find(l => l.attrs['w:ilvl'] === level);
    const override = all(num, 'w:lvlOverride').find(l => l.attrs['w:ilvl'] === level);
    const format = val(rule, 'w:numFmt');
    if (level !== '0' || !['decimal', 'bullet'].includes(format) || child(override, 'w:lvl')) {
      notices.add('Nested or custom lists use simplified markers. Check their order.');
    }
    if (format !== 'decimal') return '•';
    const key = id + '/' + level;
    const start = Number(val(override, 'w:startOverride') ?? val(rule, 'w:start') ?? 1);
    const n = counters.get(key) ?? (Number.isSafeInteger(start) && start >= 0 ? start : 1);
    counters.set(key, n + 1);
    return String(n) + '.';
  };
}

// Build a new document from a fixed set of tags. No Word markup, links, paths,
// style values or generated HTML are inserted into the browser's live DOM.
export async function readDocx(bytes, inflate) {
  const archive = openArchive(bytes, inflate);
  const notices = new Set(), budget = { nodes: 120000 };
  const part = async (name, root, required = false) => {
    if (!required && !archive.names.includes(name)) return;
    return xml(await archive.read(name, 4 * 1024 * 1024), root, budget);
  };
  const types = await part('[Content_Types].xml', 'ct:Types', true);
  if (!all(types, 'ct:Override').some(n => n.attrs.PartName === '/word/document.xml' &&
      n.attrs.ContentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')) {
    throw new Error('Save as Word Document (.docx) without macros and try again.');
  }
  const body = child(await part('word/document.xml', 'w:document', true), 'w:body');
  if (!body) throw new Error('This .docx has no document body.');
  const style = paragraphStyles(await part('word/styles.xml', 'w:styles'));
  const marker = listLabels(await part('word/numbering.xml', 'w:numbering'), notices);
  const images = pictures(archive, await part('word/_rels/document.xml.rels', 'pkg:Relationships'), notices, escape);
  const counts = { paragraphs: 0, tables: 0, images: 0 };
  if (archive.names.some(s => /^word\/(?:header\d+|footer\d+|comments|footnotes|endnotes)\.xml$/i.test(s))) notices.add(notes);
  let characters = 0, pending = false, pageBreaks = 0;

  async function inline(n, format, emit, line) {
    const children = async (node, fmt = format) => {
      for (const kid of node?.kids || []) await inline(kid, fmt, emit, line);
    };
    switch (n.tag) {
      case 'w:r': {
        const props = child(n, 'w:rPr');
        if (enabled(props, 'w:vanish') || enabled(props, 'w:webHidden')) {
          notices.add('Hidden text was skipped.');
          return;
        }
        const tags = [];
        if (enabled(props, 'w:b')) tags.push('strong');
        if (enabled(props, 'w:i')) tags.push('em');
        if (enabled(props, 'w:u') && val(props, 'w:u') !== 'none') tags.push('u');
        if (enabled(props, 'w:strike')) tags.push('s');
        if (val(props, 'w:vertAlign') === 'superscript') tags.push('sup');
        if (val(props, 'w:vertAlign') === 'subscript') tags.push('sub');
        return children(n, tags);
      }
      case 'w:t': {
        characters += n.text.length;
        if (characters > 120000) throw new Error('Use up to 120,000 characters per document.');
        let html = escape(n.text);
        for (const tag of format) html = `<${tag}>${html}</${tag}>`;
        emit(html);
        return;
      }
      case 'w:cr': case 'w:br':
        if (n.attrs['w:type'] === 'page') line();
        else emit('<br>');
        return;
      case 'w:tab': emit('&#160;&#160;&#160;'); return;
      case 'w:noBreakHyphen': emit('-'); return;
      case 'w:drawing': {
        const img = await images.draw(n);
        if (img) counts.images++;
        emit(img);
        return;
      }
      case 'w:hyperlink': notices.add('Links print as text.'); return children(n);
      case 'w:sdt': return children(child(n, 'w:sdtContent'));
      case 'w:ins': case 'w:moveTo': notices.add(revisions); return children(n);
      case 'w:del': case 'w:moveFrom': notices.add(revisions); return;
      case 'w:fldSimple': case 'w:fldChar':
        notices.add('Fields use their last saved text.'); return children(n);
      case 'w:smartTag': case 'w:customXml': case 'w:dir': case 'w:bdo': return children(n);
      case 'w:footnoteReference': case 'w:endnoteReference': notices.add(notes); return;
      case 'w:pPr': case 'w:rPr': case 'w:bookmarkStart': case 'w:bookmarkEnd': case 'w:proofErr':
      case 'w:commentRangeStart': case 'w:commentRangeEnd': case 'w:commentReference':
      case 'w:instrText': case 'w:lastRenderedPageBreak': case 'w:softHyphen': return;
      default: notices.add(omitted);
    }
  }

  async function paragraph(n, cell) {
    const { tag, classes, list, page } = style(n);
    const label = marker(list);
    if (label) classes.push('item');
    if (page && !cell) pending = true;
    const lines = [label ? `<strong>${label}</strong>&#160;&#160;` : ''];
    const emit = s => { lines[lines.length - 1] += s; };
    const line = () => cell ? emit('<br>') : lines.push('');
    for (const kid of n.kids) await inline(kid, [], emit, line);
    let printed = '';
    for (let i = 0; i < lines.length; ++i) {
      if (i && !cell) pending = true;
      if (!lines[i].trim()) continue;
      const cls = [...classes];
      if (/^<img [^>]+>$/.test(lines[i])) cls.push('picture');
      if (pending && !cell) {
        if (counts.paragraphs || counts.tables) { cls.push('new-page'); pageBreaks++; }
        pending = false;
      }
      if (++counts.paragraphs > 3200 || pageBreaks > 49) throw new Error('Split the draft into shorter documents.');
      const attr = cls.length ? ` class="${cls.join(' ')}"` : '';
      printed += `<${tag}${attr}>${lines[i]}</${tag}>`;
    }
    if (child(child(n, 'w:pPr'), 'w:sectPr')) notices.add('Sections share the same paper and print settings.');
    return printed;
  }

  async function table(n) {
    if (++counts.tables > 64) throw new Error('Use up to 64 tables per document.');
    const widths = all(child(n, 'w:tblGrid'), 'w:gridCol').map(c => Number(c.attrs['w:w']));
    const total = widths.reduce((a, b) => a + b, 0);
    const useGrid = widths.length <= 12 && widths.every(w => w > 0 && w < 1000000 && w / total >= 0.04);
    const rows = all(n, 'w:tr');
    if (rows.length > 300) throw new Error('Use up to 300 rows in one table.');
    let html = pending && (counts.paragraphs || counts.tables > 1) ? '<table class="new-page">' : '<table>';
    pending = false;
    for (const row of rows) {
      const head = enabled(child(row, 'w:trPr'), 'w:tblHeader');
      const tag = head ? 'th' : 'td';
      html += '<tr>';
      let columns = 0;
      for (const cell of all(row, 'w:tc')) {
        const props = child(cell, 'w:tcPr');
        const span = Number(val(props, 'w:gridSpan') || 1);
        columns += span;
        if (!Number.isInteger(span) || span < 1 || columns > 12) throw new Error('Use up to 12 columns in a table.');
        if (child(props, 'w:vMerge')) notices.add('Vertically merged cells may print as separate rows.');
        let attr = span > 1 ? ` colspan="${span}"` : '';
        if (useGrid && columns <= widths.length) {
          const points = widths.slice(columns - span, columns).reduce((a, b) => a + b, 0);
          attr += ` style="width:${(100 * points / total).toFixed(3)}%"`;
        }
        html += `<${tag}${attr}>${await blocks(cell, true)}</${tag}>`;
      }
      html += '</tr>';
    }
    return html + '</table>';
  }

  async function blocks(parent, cell = false) {
    let output = '';
    for (const n of parent?.kids || []) {
      if (n.tag === 'w:p') output += await paragraph(n, cell);
      else if (n.tag === 'w:tbl' && !cell) output += await table(n);
      else if (n.tag === 'w:sdt') output += await blocks(child(n, 'w:sdtContent'), cell);
      else if (n.tag === 'w:sectPr') {
        if (Number(child(n, 'w:cols')?.attrs['w:num']) > 1) notices.add('Columns flow as a single column.');
      } else if (!['w:tcPr', 'w:bookmarkStart', 'w:bookmarkEnd', 'w:proofErr'].includes(n.tag)) notices.add(omitted);
      if (output.length > 1500000) throw new Error('This draft contains too much formatting. Try a shorter document.');
    }
    return output;
  }

  const html = await blocks(body);
  if (!html || (!characters && !counts.images)) throw new Error('No printable paragraphs or embedded pictures found.');
  return { html, assets: images.assets, counts, notices: [...notices] };
}

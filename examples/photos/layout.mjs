// SPDX-License-Identifier: MIT
// Geometry is expressed in PDF points. Keep the prepared image and its print area in sync.
const papers = { A4: [595.276, 841.89], Letter: [612, 792] };
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const number = n => String(n).padStart(2, '0');
export const filename = n => 'frame-' + number(n) + '.jpg';

export function sheetLayout({ paper, landscape, perPage, title, labels, theme }, captions) {
  const [short, long] = papers[paper];
  const [width, height] = landscape ? [long, short] : [short, long];
  const [c, r] = ({ 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3] })[perPage];
  const [cols, rows] = landscape ? [r, c] : [c, r];
  const dark = theme === 'dark';
  const background = dark ? '#192322' : '#ffffff';
  const ink = dark ? '#fffff5' : '#192e29';
  const accent = dark ? '#ffb87a' : '#ad4922';
  const pad = 29, gap = 14, labelSpace = labels === 'none' ? 0 : 20;
  const top = pad + (title ? 52 : 0);
  const w = (width - pad * 2 - gap * (cols - 1)) / cols;
  const h = (height - top - pad - 1 - gap * (rows - 1)) / rows - labelSpace;
  const count = Math.ceil(captions.length / perPage);
  const pt = n => n.toFixed(3) + 'pt';
  // The title and captions use bounded type so a wide label cannot spill into another cell.
  const size = (value, room, max) => pt(Math.min(max, room / Math.max(1, [...value].length * 1.07)));
  const css = [
    '@page { size: ' + pt(width) + ' ' + pt(height) + '; margin: 0; background: ' + background + '; }',
    '* { margin: 0; padding: 0; border: 0; }',
    'body { font-family: Inter; color: ' + ink + '; }',
    '.sheet { position: relative; width: ' + pt(width) + '; height: ' + pt(height - 0.8) + '; }',
    '.next { break-before: page; }',
    '.title, .folio, .line, img, .index, .caption { position: absolute; }',
    '.title { font-family: "DM Serif Display"; line-height: 32pt; left: 29pt; top: 23pt; font-size: ' + size(title, width - pad * 2 - 79, 27) + '; }',
    '.folio { right: 29pt; top: 36pt; font-size: 9pt; color: ' + accent + '; }',
    '.line { left: 29pt; top: 64pt; height: 1pt; width: ' + pt(width - 2 * pad) + '; background: ' + ink + '; }',
    '.index, .caption { line-height: 15pt; font-size: 9pt; }',
    '.index { color: ' + accent + '; }',
    'img { width: ' + pt(w) + '; height: ' + pt(h) + '; }',
  ];
  const html = ['<!doctype html>', '<html lang="en"><head><meta charset="utf-8"></head><body>'];
  for (let page = 0; page < count; page++) {
    html.push('<div class="sheet' + (page ? ' next' : '') + '">');
    if (title) {
      html.push('  <div class="title">' + escape(title) + '</div>',
        '  <div class="folio">' + number(page + 1) + ' / ' + number(count) + '</div>',
        '  <div class="line"></div>');
    }
    const start = page * perPage;
    captions.slice(start, start + perPage).forEach((caption, i) => {
      const n = start + i + 1;
      const x = pad + (i % cols) * (w + gap);
      const y = top + Math.floor(i / cols) * (h + labelSpace + gap);
      const at = (left, top) => 'left: ' + pt(left) + '; top: ' + pt(top) + ';';
      const id = 'f' + n;
      css.push('img.' + id + ' { ' + at(x, y) + ' }');
      html.push('  <img class="' + id + '" src="assets/' + filename(n) + '" alt="Image ' + n + '">');
      if (labels !== 'none') {
        css.push('.index.' + id + ' { ' + at(x, y + h + 3) + ' }');
        html.push('  <div class="index ' + id + '">' + number(n) + '</div>');
        if (labels === 'captions' && caption) {
          css.push('.caption.' + id + ' { ' + at(x + 20, y + h + 3) + ' font-size: ' + size(caption, w - 22, 9.5) + '; }');
          html.push('  <div class="caption ' + id + '">' + escape(caption) + '</div>');
        }
      }
    });
    html.push('</div>');
  }
  html.push('</body></html>');
  return { width, height, pad, gap, top, cols, labelSpace, ink, accent, html: html.join('\n') + '\n', css: css.join('\n') + '\n', w, h, count, background };
}

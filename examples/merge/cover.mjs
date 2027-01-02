// SPDX-License-Identifier: MIT
// One US Letter sheet. The clickable rectangles in merge.mjs use the
// same positions in points as the printed rows.
export function sheetFor(count) {
  return { width: 612, height: 792, inset: 44, top: 259, step: Math.min(76, Math.floor(440 / count)) };
}

export const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const two = n => String(n).padStart(2, '0');

// Leave extra room for wide capitals and for single words with no breaks.
function fit(text, width, size) {
  let em = 0;
  for (const char of text) {
    em += /[ilI .,'|!]/.test(char) ? 0.41 : /[a-z0-9]/.test(char) && !/[wm]/.test(char) ? 0.71
      : /[A-Z]/.test(char) && !/[WM]/.test(char) ? 0.91 : 1.24;
  }
  return Math.min(size, Math.floor(10 * width / em) / 10);
}

// The artwork stays vector when the PDF is enlarged.
export function landscape() {
  const ridges = Array.from({ length: 13 }, (_, i) => {
    const y = 109 + i * 6;
    return `<path d="M0 ${y} C118 ${y - 50} 203 ${y + 22} 351 ${y - 3} S514 ${y - 64} 612 ${y - 57}"
       fill="none" stroke="#bde4c9" stroke-width="0.8"/>`;
  });
  return `<svg width="816" height="200" viewBox="0 0 612 150" xmlns="http://www.w3.org/2000/svg">
    <rect width="612" height="150" fill="#123d37"/>
    <circle cx="483" cy="61" r="46" fill="#ffb160"/>
    <path d="M0 91 L85 46 L150 64 L209 36 L312 75 L383 54 L439 89 L612 21 V150 H0 Z" fill="#427f69"/>
    <path d="M0 63 L107 84 L170 74 L273 110 L374 86 L470 95 L559 63 L612 48 V150 H0 Z" fill="#24584c"/>
    ${ridges.join('')}
    <path d="M0 107 Q175 78 294 132 Q438 124 612 74 V150 H0 Z" fill="#123d37"/>
  </svg>`;
}

export function cover({ title, sections, total }, style = 'landscape') {
  if (!['landscape', 'minimal'].includes(style)) throw new RangeError('Unknown contents style.');
  const minimal = style === 'minimal';
  const { width, height, inset, top, step } = sheetFor(sections.length);
  const css = `@page { size: ${width}pt ${height}pt; margin: 0 }
    body { margin: 0; font: 12pt Inter; color: #123d37 }
    .paper { position: relative; width: ${width}pt; height: ${height}pt; background: #fcfaf3 }
    .art, .art svg { width: 612pt; height: 150pt }
    h1, p, .rule { position: absolute; left: ${inset}pt; margin: 0; white-space: nowrap }
    h1 { top: 166pt; font: ${fit(title, 510, 37)}pt 'DM Serif Display'; line-height: 44pt }
    p { line-height: 20pt }
    .key, .no { font: bold 10pt Inter; color: #357363 }
    .key { top: 229pt }
    .end { left: auto; right: ${inset}pt; text-align: right }
    .rule { width: ${width - 2 * inset}pt; border-top: 0.65pt solid #abc1b2 }
    .no { color: #a14724; line-height: 20pt }
    .foot { top: 737pt }
    .name { left: 91pt; width: 408pt }
    .start { font: bold 15pt Inter; line-height: 20pt }
    ${minimal ? `body, .key, .no { color: #222 }
    .paper { background: white }
    .rule { border-color: #777 }
    h1 { font-family: Inter; font-weight: bold }
    .intro { top: 44pt; font: bold 11pt Inter; }
    .line { top: 77pt; border-top: 2pt solid #222 }` : ''}
  `;
  const entries = sections.map(({ name, start }, i) => {
    const y = top + i * step;
    const baseline = y + Math.floor((step - 20) / 2);
    return `<div class="rule" style="top: ${y}pt"></div>
      <p class="no" style="top: ${baseline}pt">${two(i+1)}</p>
      <p class="name" style="top: ${baseline}pt; font-size: ${fit(name, 400, 17)}pt">${escape(name)}</p>
      <p class="start end" style="top: ${baseline}pt">${two(start)}</p>`;
  });
  const html = `<div class="paper">${minimal
      ? '<p class="intro">DOCUMENT INDEX</p><div class="rule line"></div>'
      : `<div class="art">${landscape()}</div>`}
    <h1>${escape(title)}</h1>
    <p class="key">CONTENTS</p><p class="key end">PAGE</p>
    ${entries.join('')}
    <div class="rule" style="top: ${top + sections.length * step}pt"></div>
    <p class="key foot">${two(sections.length)} SECTION${sections.length === 1 ? '' : 'S'}</p>
    <p class="key foot end">${two(total)} PAGES</p></div>`;
  return { html, css, maxPages: 1 };
}

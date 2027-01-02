// SPDX-License-Identifier: MIT
import { pageLabel } from './pairing.js';
import { dpi, fraction, sizeLabel } from './compare.js';

export function summary(pages) {
  const count = status => pages.filter(page => page.status === status).length;
  if (!count('Added') && !count('Removed')) {
    return `${count('Changed')} of ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} changed`;
  }
  return ['Added', 'Removed', 'Changed', 'Same'].filter(count).map(status =>
    `${count(status)} ${status === 'Same' ? 'unchanged' : status.toLowerCase()}`).join(' · ');
}

export function review(files, results, tolerance, pairing) {
  return {
    files: files.map(({ name, size }, i) => ({
      role: i ? 'revision' : 'original', name, bytes: size,
      pages: results.filter(page => i ? page.revision : page.original).length,
    })),
    dpi, tolerance, pairing, comparison: 'Any RGB channel difference greater than the tolerance on opaque white',
    coordinates: 'Page sizes in points. Pixel bounds from the top left. Pages are 1-based. A null page is absent.',
    pages: results,
  };
}

// Filenames are untrusted text. Keep full Unicode names in JSON. Use a short,
// printable label in the PDF so unusual filenames cannot break its layout.
function label(file) {
  const safe = file.name.replace(/[^\x20-\x7e]/g, '?');
  const text = safe.length > 37 ? safe.slice(0, 29) + '...' + safe.slice(-5) : safe;
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const css = `
@page { size: 612pt 792pt; margin: 36pt 42pt; }
body { margin: 0; font: 10pt Inter; color: #1e2332; }
header { border-bottom: 1.5pt solid #4737c6; padding-bottom: 10pt; margin-bottom: 16pt;
  color: #4737c6; font: bold 9pt Inter; letter-spacing: 1.2pt; }
h1 { margin: 0 0 7pt; font: 27pt 'DM Serif Display'; }
p { line-height: 1.4; margin: 4pt 0 10pt; }
table { border-collapse: collapse; width: 100%; margin: 10pt 0; }
td, th { text-align: left; padding: 3pt 6pt; border-bottom: .6pt solid #dcddeb; font-size: 9pt; }
th { background: #eae9ff; padding: 6pt; }
.mark { font-weight: bold; color: #4833be; }
.note { font-size: 9pt; color: #52586c; }
.detail { page-break-before: always; }
.frame { padding: 8pt; border: 1pt solid #d8dbea; text-align: center; margin: 12pt 0; }
.zoom { table-layout: fixed; }
.zoom th { font-size: 8pt; color: #43379a; }
.zoom td { border: .6pt solid #dcddeb; padding: 5pt; vertical-align: middle; }
.rose { color: #b20f50; }
.green { color: #00675d; }
`;
export async function report(data, previews, render, signal) {
  const { files, pages, tolerance } = data;
  const edited = pages.filter(page => page.status !== 'Same');
  const header = '<header>FULLBLEED &nbsp; / &nbsp; PDF COMPARISON</header>';
  const assets = {};
  const pairing = data.pairing === 'number' ? 'page number' : 'visual similarity in document order';
  const columns = '<table><tr><th>Page</th><th>Result</th><th>Size change</th><th>Areas</th><th>Pixels</th><th>Share</th></tr>';
  let html = `${header}<h1>${summary(pages)}</h1>
    <p>A &nbsp; Original &nbsp; <b>${label(files[0])}</b> &nbsp; (${files[0].pages} pp.)<br>
    B &nbsp; Revision &nbsp; <b>${label(files[1])}</b> &nbsp; (${files[1].pages} pp.)</p>${columns}`;
  // Two 25-page documents can yield more than 25 rows.
  const rows = 25;
  for (const [i, page] of pages.entries()) {
    if (i && i % rows === 0) html += `</table><div class="detail">${header}</div>${columns}`;
    html += `<tr><td>${pageLabel(page)}</td><td class="${page.status === 'Same' ? '' : 'mark'}">${page.status}</td>
      <td>${page.sizeChanged ? 'Yes' : '–'}</td><td>${page.areas.length}</td>
      <td>${page.changedPixels}</td><td>${fraction(page).replace('<', '&lt;')}</td></tr>`;
  }
  html += `</table><p class="note">Paired by ${pairing} and aligned at the top left. PDF.js rendered both files on
    white at ${dpi} dpi. Pixels count when any RGB channel differs by more than ${tolerance} out of 255.
    Areas group nearby pixels. Added, removed and resized pages count even if blank.</p>
    <p class="note">A visual match does not verify links, text extraction, tags or reading order.
    Review visible content before sharing this report.</p>`;
  for (const page of edited) {
    const key = 'page-' + page.number + '.jpg';
    const { page: image, detail } = previews.get(page.number);
    assets[key] = image;
    let focus = '';
    if (detail) {
      const left = 'original-' + page.number + '.png';
      const right = 'revision-' + page.number + '.png';
      assets[left] = detail.original;
      assets[right] = detail.revision;
      focus = `<table class="zoom"><tr>
        <th>A &nbsp; / &nbsp; ORIGINAL &nbsp; · &nbsp; PAGE ${page.originalPage}</th>
        <th>B &nbsp; / &nbsp; REVISION &nbsp; · &nbsp; PAGE ${page.revisionPage}</th></tr>
        <tr><td><img src="assets/${left}" style="width:${detail.width}pt"></td>
        <td><img src="assets/${right}" style="width:${detail.width}pt"></td></tr></table>`;
    }
    const scale = Math.min(505 / page.width, (detail ? 381 : 510) / page.height);
    const width = Math.max(1, Math.floor(page.width * scale));
    const inset = Math.max(0, Math.floor((505 - width) / 2));
    const paired = page.original && page.revision;
    const note = paired
      ? '<b class="rose">Pink</b> shows lighter pixels in the revision. <b class="green">Teal</b> shows darker pixels or a color change of equal brightness.'
      : `Page ${page.originalPage || page.revisionPage} appears only in the ${page.original ? 'original' : 'revision'}. The whole page is shown in color.`;
    html += `<section class="detail">${header}<h1>${pageLabel(page)} &nbsp; / &nbsp; ${page.status}</h1>
      <p>Original &nbsp; ${sizeLabel(page.original)} &nbsp; &nbsp; Revision &nbsp; ${sizeLabel(page.revision)}</p>
      ${paired ? `<p>${page.changedPixels} changed pixel${page.changedPixels === 1 ? '' : 's'} &nbsp; / &nbsp;
      ${page.areas.length} highlighted area${page.areas.length === 1 ? '' : 's'}</p>` : ''}
      ${focus}
      <div class="frame" style="margin-left:${inset}pt;margin-right:${inset}pt"><img src="assets/${key}" style="width:${width}pt"></div>
      <p class="note">${note}</p></section>`;
  }
  const expected = Math.ceil(pages.length / rows) + edited.length;
  const result = await render({ html, css, assets, maxPages: expected, signal });
  if (result.pages !== expected) throw Error('Unexpected report pagination. Download JSON to review the changes.');
  return result.pdf;
}

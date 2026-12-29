// SPDX-License-Identifier: MIT
import { createRenderer } from './fullbleed/client.js';
import { dpi, fraction, sizeLabel } from './compare.js';

const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', import.meta.url) });
export const render = options => renderer.renderPdf({ timeoutMs: 60000, ...options });

export function review(files, results, tolerance) {
  return {
    files: files.map(({ name, size }, i) => ({
      role: i ? 'revision' : 'original', name, bytes: size,
      pages: results.filter(page => i ? page.revision : page.original).length,
    })),
    dpi, tolerance, comparison: 'Any RGB channel difference greater than the tolerance on opaque white',
    coordinates: 'Page sizes in points. Pixel bounds from the top left, aligned by page number.',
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
.rose { color: #b20f50; }
.green { color: #00675d; }
`;
export async function report(data, previews, signal) {
  const { files, pages, tolerance } = data;
  const edited = pages.filter(page => page.status !== 'Same');
  const header = '<header>FULLBLEED &nbsp; / &nbsp; PDF COMPARISON</header>';
  const assets = {};
  let html = `${header}<h1>${edited.length} of ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} changed</h1>
    <p>Original &nbsp; <b>${label(files[0])}</b> &nbsp; (${files[0].pages} pp.)<br>
    Revision &nbsp; <b>${label(files[1])}</b> &nbsp; (${files[1].pages} pp.)</p>
    <table><tr><th>Page</th><th>Result</th><th>Size change</th><th>Areas</th><th>Pixels</th><th>Share</th></tr>`;
  for (const page of pages) {
    html += `<tr><td>${page.number}</td><td class="${page.status === 'Same' ? '' : 'mark'}">${page.status}</td>
      <td>${page.sizeChanged ? 'Yes' : '–'}</td><td>${page.areas.length}</td>
      <td>${page.changedPixels}</td><td>${fraction(page).replace('<', '&lt;')}</td></tr>`;
  }
  html += `</table><p class="note">Paired by page number and aligned at the top left. PDF.js rendered both files on
    white at ${dpi} dpi. Pixels count when any RGB channel differs by more than ${tolerance} out of 255.
    Areas group nearby pixels. Added, removed and resized pages count even if blank.</p>
    <p class="note">A visual match does not verify links, text extraction, tags or reading order.
    Review visible content before sharing this report.</p>`;
  for (const page of edited) {
    const key = 'page-' + page.number + '.jpg';
    assets[key] = previews.get(page.number);
    const scale = Math.min(505 / page.width, 510 / page.height);
    html += `<section class="detail">${header}<h1>Page ${page.number} &nbsp; / &nbsp; ${page.status}</h1>
      <p>Original &nbsp; ${sizeLabel(page.original)} &nbsp; &nbsp; Revision &nbsp; ${sizeLabel(page.revision)}</p>
      <p>${page.changedPixels} changed pixel${page.changedPixels === 1 ? '' : 's'} &nbsp; / &nbsp;
      ${page.areas.length} highlighted area${page.areas.length === 1 ? '' : 's'}</p>
      <div class="frame"><img src="assets/${key}" style="width:${Math.max(1, Math.floor(page.width * scale))}pt"></div>
      <p class="note"><b class="rose">Pink</b> shows lighter pixels in the revision.
      <b class="green">Teal</b> shows darker pixels or a color change of equal brightness.</p></section>`;
  }
  const result = await render({ html, css, assets, maxPages: 26, signal });
  if (result.pages !== 1 + edited.length) throw Error('Unexpected report pagination. Download JSON to review the changes.');
  return result.pdf;
}

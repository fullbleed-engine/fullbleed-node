// SPDX-License-Identifier: MIT
// Pass renderPdf from 'fullbleed' in Node or from createRenderer() in a browser.
import { degrees, PDFDocument } from 'pdf-lib';

export function visiblePage(page) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const w = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const h = Math.min(media.y + media.height, crop.y + crop.height) - y;
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(angle) || !(w > 0 && h > 0)) {
    throw new Error('Choose a page with a visible crop box and a right-angle rotation.');
  }
  return { x, y, angle, width: angle % 180 ? h : w, height: angle % 180 ? w : h };
}

// A reader displays /Rotate clockwise. Place the fragment's lower-left corner
// in PDF space and counter-rotate the artwork so the text stays upright.
function position(view, left, bottom) {
  const { x, y, width, height, angle } = view;
  switch (angle) {
    case 0:   return { x: x + left, y: y + height - bottom };
    case 90:  return { x: x + bottom, y: y + left };
    case 180: return { x: x + width - left, y: y + bottom };
    case 270: return { x: x + height - bottom, y: y + width - left };
  }
}

/** Draw one fixed-size fragment. Distances start at the visible top left in PDF user units. */
export async function drawHtml(page, renderPdf, { html, css = '', left, top, width, height }) {
  const view = visiblePage(page);
  if (![left, top, width, height].every(Number.isFinite)
      || left < 0 || top < 0 || width <= 0 || height <= 0
      || left + width > view.width || top + height > view.height) {
    throw new RangeError('Keep the entire box inside the visible page.');
  }

  let pdf;
  try {
    ({ pdf } = await renderPdf({
      html, maxPages: 1,
      css: `body { margin: 0; }\n${css}\n@page { size: ${width}pt ${height}pt; margin: 0; }`,
    }));
  } catch (error) {
    if (error.code !== 'PAGE_LIMIT') throw error;
    throw new RangeError('The text needs more than one page. Enlarge the box or choose Append pages.');
  }
  const fragment = await PDFDocument.load(pdf, { updateMetadata: false });
  const size = fragment.getPage(0).getSize();
  if (fragment.getPageCount() !== 1 || Math.abs(size.width - width) > 0.01
      || Math.abs(size.height - height) > 0.01) {
    throw new Error('The fragment must fit one page at the requested size. Check your @page rules.');
  }

  const stamp = await page.doc.embedPage(fragment.getPage(0));
  page.drawPage(stamp, { ...position(view, left, top + height), rotate: degrees(view.angle) });
}

/** Append every generated page in reading order. The caller decides when to save. */
export async function appendHtml(doc, renderPdf, { html, css = '', maxPages = 20 }) {
  const { pdf } = await renderPdf({ html, css, maxPages });
  const section = await PDFDocument.load(pdf, { updateMetadata: false });
  const pages = await doc.copyPages(section, section.getPageIndices());
  for (const page of pages) doc.addPage(page);
  return pages;
}

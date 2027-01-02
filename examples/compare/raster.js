// SPDX-License-Identifier: MIT
import { compare, dimensions, dpi, maxPages, checkFile } from './compare.js';
import { align, byNumber, edge } from './pairing.js';

export async function openPdf(file, signal, getDocument, resources) {
  checkFile(file);
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = getDocument({
    data, useSystemFonts: false, enableXfa: false, stopAtErrors: true,
    ...resources, cMapPacked: true, canvasMaxAreaInBytes: 64 * 1024 * 1024,
  });
  const destroy = () => task.destroy().catch(() => {});
  signal.addEventListener('abort', destroy, { once: true });
  let doc;
  try {
    doc = await task.promise;
    signal.throwIfAborted();
    if (!doc.numPages || doc.numPages > maxPages) throw Error(`Choose a PDF with 1 to ${maxPages} pages.`);
  } catch (error) {
    signal.removeEventListener('abort', destroy);
    await destroy();
    if (error.name === 'PasswordException') throw Error('Password required. Choose an unlocked PDF.');
    if (!doc) throw Error('Could not open this PDF. Check the file and try again.');
    throw error;
  }
  return {
    count: doc.numPages,
    async page(number) {
      if (number === null) return null;
      const page = await doc.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      return { page, size: { width, height } };
    },
    close() {
      signal.removeEventListener('abort', destroy);
      return destroy();
    },
  };
}

async function paint(info, target, signal, scale = dpi / 72) {
  signal.throwIfAborted();
  const context = target.getContext('2d', { willReadFrequently: true });
  context.fillStyle = 'white';
  context.fillRect(0, 0, target.width, target.height);
  if (info) {
    const { page } = info;
    const task = page.render({ canvas: target, viewport: page.getViewport({ scale }) });
    const cancel = () => task.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await task.promise;
    } finally {
      signal.removeEventListener('abort', cancel);
      page.cleanup();
    }
  }
  signal.throwIfAborted();
  return context.getImageData(0, 0, target.width, target.height).data;
}

async function thumbnails(doc, canvas, signal) {
  const images = [];
  const surface = canvas(edge, edge);
  try {
    for (let i = 1; i <= doc.count; i++) {
      signal.throwIfAborted();
      const info = await doc.page(i);
      const { width, height } = info.size;
      dimensions(info.size, null); // Enforce the full-size limit before any drawing.
      images.push(await paint(info, surface, signal, edge / Math.max(width, height)));
    }
    return images;
  } finally {
    surface.width = 0;
  }
}

export async function pagePairs([a, b], pairing, signal, canvas) {
  if (pairing === 'number') return byNumber(a.count, b.count);
  if (pairing !== 'content') throw Error('Choose content or number for page pairing.');
  const left = await thumbnails(a, canvas, signal);
  const right = await thumbnails(b, canvas, signal);
  signal.throwIfAborted();
  return align(left, right);
}

export async function inspect(docs, position, tolerance, signal, canvas) {
  const [left, right] = await Promise.all([
    docs[0].page(position.originalPage), docs[1].page(position.revisionPage),
  ]);
  signal.throwIfAborted();
  const a = left?.size ?? null;
  const b = right?.size ?? null;
  const { width, height } = dimensions(a, b);
  const original = canvas(width, height);
  const revision = canvas(width, height);
  const changes = canvas(width, height);
  try {
    const before = await paint(left, original, signal);
    const after = await paint(right, revision, signal);
    const ctx = changes.getContext('2d');
    const mask = a && b ? ctx.createImageData(width, height) : null;
    const result = { ...position, ...compare(a, b, before, after, tolerance, mask?.data) };
    // For an insertion or deletion the entire sheet is new. Preserve its
    // real colors in the viewer, thumbnail and report.
    if (!mask) {
      ctx.drawImage(a ? original : revision, 0, 0);
      return { result, original, revision, changes };
    }
    ctx.putImageData(mask, 0, 0);
    ctx.strokeStyle = '#5c49de';
    ctx.lineWidth = 2;
    for (const box of result.areas) {
      const x = Math.max(1, box.x - 6), y = Math.max(1, box.y - 6);
      ctx.strokeRect(x, y, Math.min(width - 1, box.x + box.width + 6) - x,
        Math.min(height - 1, box.y + box.height + 6) - y);
    }
    return { result, original, revision, changes };
  } catch (error) {
    release({ original, revision, changes });
    throw error;
  }
}

// Keep the full-page mask, and put unmarked crops of the same area next
// to each other in the PDF. Prefer the largest compact edit by pixel count.
// Always bound both the stored preview size and the amount of report space.
export async function preview(view, canvas, encode) {
  const { result, changes } = view;
  const scale = Math.min(1, 920 / Math.max(result.width, result.height));
  const small = canvas(Math.max(1, Math.round(result.width * scale)), Math.max(1, Math.round(result.height * scale)));
  small.getContext('2d').drawImage(changes, 0, 0, small.width, small.height);
  const page = await encode(small, 'jpeg');
  if (result.status !== 'Changed') return { page };
  let box;
  for (const area of result.areas) {
    if (area.width <= 264 && area.height <= 68 && (!box || area.pixels > box.pixels)) box = area;
  }
  if (!box) return { page };
  // Leave room for neighboring words when only a digit in a large
  // heading changes. Include a nearby page edge if the edit still fits.
  const w = Math.min(result.width, Math.max(184, box.width + 68, Math.min(310, box.height * 13)));
  const h = Math.min(result.height, Math.max(50, box.height + 30));
  let x = Math.min(result.width - w, Math.max(0, Math.round(box.x + (box.width - w) / 2)));
  if (result.width - w - x < w * .4 && box.x >= result.width - w + 12) x = result.width - w;
  else if (x < w * .4 && box.x + box.width <= w - 12) x = 0;
  const y = Math.min(result.height - h, Math.max(0, Math.round(box.y + (box.height - h) / 2)));
  const detail = { width: Math.max(1, Math.floor(Math.min(240, 66 * w / h))) };
  for (const name of ['original', 'revision']) {
    const crop = canvas(w, h);
    crop.getContext('2d').drawImage(view[name], x, y, w, h, 0, 0, w, h);
    detail[name] = await encode(crop, 'png');
  }
  return { page, detail };
}

export function release(view) {
  if (view) for (const key of ['original', 'revision', 'changes']) view[key].width = 0;
}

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

export function release(view) {
  if (view) for (const key of ['original', 'revision', 'changes']) view[key].width = 0;
}

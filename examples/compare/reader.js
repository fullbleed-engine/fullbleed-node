// SPDX-License-Identifier: MIT
import { getDocument, GlobalWorkerOptions } from './pdf.js';
import { compare, dimensions, dpi, maxPages, checkFile } from './compare.js';

const url = path => new URL(path, import.meta.url).href;
GlobalWorkerOptions.workerSrc = url('pdf.worker.js');

export async function open(file, signal) {
  checkFile(file);
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = getDocument({
    data, useSystemFonts: false, enableXfa: false, stopAtErrors: true,
    cMapUrl: url('cmaps/'), cMapPacked: true, standardFontDataUrl: url('standard_fonts/'),
    iccUrl: url('iccs/'), wasmUrl: url('wasm/'), canvasMaxAreaInBytes: 64 * 1024 * 1024,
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
      if (number > doc.numPages) return null;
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

export function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

async function paint(info, target, signal) {
  signal.throwIfAborted();
  const context = target.getContext('2d', { willReadFrequently: true });
  context.fillStyle = 'white';
  context.fillRect(0, 0, target.width, target.height);
  if (info) {
    const { page } = info;
    const task = page.render({ canvas: target, viewport: page.getViewport({ scale: dpi / 72 }) });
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

// Keep only the selected pair of full-size canvases. Report previews and thumbnails
// are reduced immediately so memory does not grow by several canvases per page.
export async function inspect(pair, number, tolerance, signal) {
  const [left, right] = await Promise.all(pair.map(doc => doc.page(number)));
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
    const mask = ctx.createImageData(width, height);
    const result = { number, ...compare(a, b, before, after, tolerance, mask.data) };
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

export function scaled(image, bound) {
  const scale = Math.min(1, bound / Math.max(image.width, image.height));
  const reduced = canvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const context = reduced.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, reduced.width, reduced.height);
  return reduced;
}

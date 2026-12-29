// SPDX-License-Identifier: MIT
export const dpi = 108;
export const maxPages = 25;
export const maxBytes = 20 * 1024 * 1024;
const tile = 12;

export function checkFile({ size }) {
  if (!size) throw Error('This file is empty. Choose a PDF.');
  if (size > maxBytes) throw Error('Choose a PDF of 20 MiB or less.');
}

export function dimensions(a, b) {
  const width = Math.ceil(Math.max(a?.width || 0, b?.width || 0) * dpi / 72);
  const height = Math.ceil(Math.max(a?.height || 0, b?.height || 0) * dpi / 72);
  if (!(width > 0 && height > 0 && width <= 6000 && height <= 6000 && width * height <= 5_000_000)) {
    throw Error('This page is too large or has invalid dimensions. Use a smaller page size.');
  }
  return { width, height };
}

// Join touching tiles, including diagonals. Keep exact pixel bounds within each group.
function areas(cells, stride) {
  const groups = [];
  for (const [index, seed] of cells) {
    cells.delete(index);
    const todo = [index];
    while (todo.length) {
      const current = todo.pop();
      for (const dy of [-stride, 0, stride]) {
        for (const dx of [-1, 0, 1]) {
          const next = current + dy + dx;
          const cell = cells.get(next);
          if (!cell) continue;
          cells.delete(next);
          todo.push(next);
          seed.x = Math.min(seed.x, cell.x);
          seed.y = Math.min(seed.y, cell.y);
          seed.right = Math.max(seed.right, cell.right);
          seed.bottom = Math.max(seed.bottom, cell.bottom);
          seed.pixels += cell.pixels;
        }
      }
    }
    const { x, y, right, bottom, pixels } = seed;
    groups.push({ x, y, width: right - x + 1, height: bottom - y + 1, pixels });
  }
  return groups.sort((a, b) => a.y - b.y || a.x - b.x);
}

// Both images are opaque RGBA on identically sized white canvases.
// The optional output is only needed when displaying or printing a preview.
export function compare(original, revision, a, b, tolerance, output) {
  const { width, height } = dimensions(original, revision);
  const length = width * height * 4;
  if (length !== a.length || b.length !== length || (output && output.length !== length)) {
    throw Error('Image dimensions do not agree.');
  }
  const cells = new Map();
  const stride = Math.ceil(width / tile) + 1; // Blank column prevents wrapping between rows.
  let changedPixels = 0;
  for (let y = 0, i = 0; y < height; y++) {
    const row = Math.floor(y / tile) * stride;
    for (let x = 0; x < width; x++, i += 4) {
      const r = a[i] - b[i];
      const g = a[i + 1] - b[i + 1];
      const blue = a[i + 2] - b[i + 2];
      const differs = Math.max(Math.abs(r), Math.abs(g), Math.abs(blue)) > tolerance;
      if (differs) {
        changedPixels++;
        const key = row + Math.floor(x / tile);
        const box = cells.get(key);
        if (box) {
          box.x = Math.min(box.x, x);
          box.right = Math.max(box.right, x);
          box.bottom = y;
          box.pixels++;
        } else {
          cells.set(key, { x, y, right: x, bottom: y, pixels: 1 });
        }
      }
      if (!output) continue;
      if (differs) {
        const darker = 299 * r + 587 * g + 114 * blue >= 0;
        output[i] = darker ? 0 : 213;
        output[i + 1] = darker ? 125 : 9;
        output[i + 2] = darker ? 117 : 87;
      } else {
        output[i] = 62 + b[i] * .757;
        output[i + 1] = 62 + b[i + 1] * .757;
        output[i + 2] = 62 + b[i + 2] * .757;
      }
      output[i + 3] = 255;
    }
  }
  const sizeChanged = Boolean(original && revision &&
    (Math.abs(original.width - revision.width) > .01 || Math.abs(original.height - revision.height) > .01));
  const status = !original ? 'Added' : !revision ? 'Removed' : changedPixels || sizeChanged ? 'Changed' : 'Same';
  return {
    status, original, revision, sizeChanged, width, height, changedPixels,
    areas: areas(cells, stride),
  };
}

export function fraction(result) {
  const ratio = 100 * result.changedPixels / (result.width * result.height);
  return ratio && ratio < .01 ? '<0.01%' : ratio.toFixed(2) + '%';
}
export const sizeLabel = size => size ? [size.width, size.height].map(n => +n.toFixed(2)).join(' × ') + ' pt' : 'No page';

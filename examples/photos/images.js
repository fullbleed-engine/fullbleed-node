// SPDX-License-Identifier: MIT
// Only local files and the six same-site examples reach the decoder.
export const MiB = 1024 * 1024;
export const maxPhotos = 12;
const maxSide = 12000;
const maxPixels = 32_000_000;
const invalid = 'Choose a readable JPEG or PNG. Convert HEIC, WebP and other formats first.';

function dimensions(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 33 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
    for (let p = 33; p + 8 <= bytes.length; p += view.getUint32(p) + 12) {
      const chunk = view.getUint32(p + 4);
      if (chunk === 0x6163544c) throw new Error('Use a still PNG instead of an animated PNG.');
      if (chunk === 0x49444154) return [view.getUint32(16), view.getUint32(20)];
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let p = 2;
    while (p + 9 < bytes.length && bytes[p] === 0xff) {
      while (bytes[p] === 0xff) p++;
      if (p + 8 >= bytes.length) break;
      const tag = bytes[p++];
      const length = view.getUint16(p);
      if (length < 2 || tag === 0xda || tag === 0xd9) break;
      if (tag === 0xc0 || tag === 0xc1 || tag === 0xc2) {
        return [view.getUint16(p + 5), view.getUint16(p + 3)];
      }
      p += length;
    }
  }
  throw new Error(invalid);
}

function checkSize(width, height) {
  if (!width || !height) throw new Error(invalid);
  if (Math.max(width, height) > maxSide || width * height > maxPixels) {
    throw new Error('Resize to 32 megapixels or fewer, with neither side over 12,000 pixels.');
  }
}

async function decode(file) {
  let image;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(invalid);
  }
  try {
    checkSize(image.width, image.height);
    return image;
  } catch (error) {
    image.close();
    throw error;
  }
}

function jpeg(canvas, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === 'image/jpeg') resolve(blob);
    else reject(new Error('Your browser could not prepare this image. Try a smaller one.'));
  }, 'image/jpeg', quality));
}

export async function loadPhoto(file, caption = '') {
  if (file.size > 16 * MiB) throw new Error('Choose files no larger than 16 MiB each.');
  const bytes = new Uint8Array(await file.slice(0, MiB).arrayBuffer());
  checkSize(...dimensions(bytes));
  // Use the detected type even if the file extension or OS media type was wrong.
  const source = file.slice(0, file.size, bytes[0] === 0xff ? 'image/jpeg' : 'image/png');
  const bitmap = await decode(source);
  try {
    const { width, height } = bitmap;
    const scale = Math.min(1, 520 / Math.max(width, height));
    const thumb = document.createElement('canvas');
    thumb.width = Math.max(1, Math.round(scale * width));
    thumb.height = Math.max(1, Math.round(scale * height));
    thumb.getContext('2d').drawImage(bitmap, 0, 0, thumb.width, thumb.height);
    const url = URL.createObjectURL(await new Promise(resolve => thumb.toBlob(resolve)));
    return { source, caption, width, height, turn: 0, thumb, url };
  } finally {
    bitmap.close();
  }
}

// Center the full image, or take a centered crop. Rotations are applied after EXIF orientation.
export function drawFrame(ctx, image, turn, crop, x, y, width, height) {
  const odd = turn % 2;
  const fitX = width / (odd ? image.height : image.width);
  const fitY = height / (odd ? image.width : image.height);
  const scale = crop ? Math.max(fitX, fitY) : Math.min(fitX, fitY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(turn * Math.PI / 2);
  ctx.scale(scale, scale);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  ctx.restore();
}

// Re-encode the composited pixels. Do not copy source file names or metadata into either download.
export async function prepareFrame(photo, layout, settings) {
  const scale = settings.compact ? 96 / 72 : 150 / 72;
  const width = Math.round(layout.w * scale);
  const height = Math.round(layout.h * scale);
  const { turn } = photo;
  const key = [width, height, turn, settings.crop, layout.background, settings.compact].join('/');
  if (photo.cache?.key === key) return photo.cache.data;
  const image = await decode(photo.source);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = layout.background;
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    drawFrame(ctx, image, turn, settings.crop, 0, 0, width, height);
    const blob = await jpeg(canvas, settings.compact ? 0.79 : 0.92);
    const data = new Uint8Array(await blob.arrayBuffer());
    photo.cache = { key, data };
    return data;
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}

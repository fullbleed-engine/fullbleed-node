// SPDX-License-Identifier: MIT
import { all, find } from './xml.mjs';

// Bound decoded pixels before sending any picture to the renderer.
function dimensions(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length >= 24 && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
      data.getUint32(8) === 13 && data.getUint32(12) === 0x49484452) {
    return ['png', data.getUint32(16), data.getUint32(20)];
  }
  if (bytes[0] !== 255 || bytes[1] !== 216) return [];
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i++] !== 255) break;
    while (bytes[i] === 255) i++;
    if (i + 8 >= bytes.length) break;
    const marker = bytes[i++], length = data.getUint16(i);
    if (length < 2 || i + length > bytes.length || marker === 218) break;
    if ([192, 193, 194].includes(marker) && length >= 8) {
      return ['jpg', data.getUint16(i + 5), data.getUint16(i + 3)];
    }
    i += length;
  }
  return [];
}

export function pictures(archive, rels, notices, escape) {
  const links = new Map();
  const assets = {}, files = new Map();
  let pixels = 0, total = 0;
  for (const { attrs } of all(rels, 'pkg:Relationship')) {
    const target = (attrs.Target || '').replace(/^\/word\//, '');
    if ((attrs.TargetMode || 'Internal') === 'Internal' && attrs.Type?.endsWith('/image') &&
        /^media\/[^/\\:?%#]+$/i.test(target) && archive.names.includes('word/' + target)) {
      links.set(attrs.Id, 'word/' + target);
    }
  }
  return { assets, async draw(drawing) {
    const path = links.get(find(drawing, 'a:blip')?.attrs['r:embed']);
    if (++total > 24) throw new Error('Print up to 24 pictures per document.');
    if (path && !files.has(path)) {
      const bytes = await archive.read(path);
      const [type, w, h] = dimensions(bytes);
      if (type && w && h) {
        pixels += w * h;
        if (Math.max(w, h) > 8192 || pixels > 18000000) {
          throw new Error('Resize the pictures to a combined 18 megapixels or less and try again.');
        }
        const name = 'picture-' + (files.size + 1) + '.' + type;
        files.set(path, { name, w, h });
        assets[name] = bytes;
      } else files.set(path, null);
    }
    const img = files.get(path);
    if (!img) {
      notices.add('A linked picture, drawing or unsupported image was omitted. Embed a PNG or JPEG to print it.');
      return '';
    }
    if (find(drawing, 'wp:anchor') || find(drawing, 'a:srcRect')) {
      notices.add('Floating or cropped pictures print inline at their full aspect ratio.');
    }
    const cx = Number(find(drawing, 'wp:extent')?.attrs.cx);
    const points = cx > 0 ? cx / 12700 : img.w * 0.75;
    const width = Math.max(1, Math.min(points, 490, 500 * img.w / img.h));
    const measure = width >= 425 && img.w / img.h >= 2 ? '100%' : width.toFixed(2) + 'pt';
    const alt = find(drawing, 'wp:docPr')?.attrs.descr?.slice(0, 300) || '';
    return `<img src="assets/${img.name}" alt="${escape(alt)}" style="width:${measure}">`;
  }};
}

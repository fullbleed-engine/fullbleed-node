// SPDX-License-Identifier: MIT
// Read only the in-memory parts of a small, unencrypted DOCX. Never extract paths.
export const maxBytes = 8 * 1024 * 1024;
const invalid = 'Choose a valid, unencrypted .docx file saved by Word or LibreOffice.';
const check = (ok, message = invalid) => { if (!ok) throw new Error(message); };
const decoder = new TextDecoder('utf-8', { fatal: true });
const checksums = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; ++bit) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

async function expand(part, size) {
  let stream;
  try {
    stream = new DecompressionStream('deflate-raw');
  } catch {
    throw new Error('This file needs ZIP support. Use a recent browser or Node.js 24.');
  }
  const reader = new Blob([part]).stream().pipeThrough(stream).getReader();
  const bytes = new Uint8Array(size);
  let used = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      check(used + value.length <= size);
      bytes.set(value, used);
      used += value.length;
    }
    check(used === size);
    return bytes;
  } catch {
    await reader.cancel().catch(() => {});
    throw new Error(invalid);
  }
}

export function openArchive(bytes, inflate = expand) {
  check(bytes instanceof Uint8Array && bytes.length >= 22);
  check(bytes.length <= maxBytes, 'Choose a .docx file up to 8 MiB.');
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = offset => data.getUint16(offset, true);
  const u32 = offset => data.getUint32(offset, true);
  let end = bytes.length - 22;
  while (end > 0 && end >= bytes.length - 65557 &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) --end;
  check(end > 0 && u32(end) === 0x06054b50 && u32(0) === 0x04034b50 && u32(end + 4) === 0);
  const count = u16(end + 10);
  const directory = u32(end + 16);
  check(count > 0 && count <= 512 && u16(end + 8) === count && directory + u32(end + 12) === end);
  let cursor = directory, total = 0;
  const parts = new Map();
  for (let n = 0; n < count; ++n) {
    check(cursor + 46 <= end && u32(cursor) === 0x02014b50);
    const flags = u16(cursor + 8), method = u16(cursor + 10), crc = u32(cursor + 16);
    const packed = u32(cursor + 20), size = u32(cursor + 24);
    const length = u16(cursor + 28), local = u32(cursor + 42);
    const next = cursor + 46 + length + u16(cursor + 30) + u16(cursor + 32);
    check(next <= end && length && length <= 512 && !(flags & ~0x80e) && [0, 8].includes(method));
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + length));
    check(!/[\\:\x00-\x1f]/.test(name) && !name.replace(/\/$/, '').split('/').some(s => !s || s === '.' || s === '..'));
    check(!parts.has(name) && !/vbaproject\.bin$/i.test(name));
    check(local + 30 <= directory && u32(local) === 0x04034b50 && u16(local + 6) === flags &&
      u16(local + 8) === method && u16(local + 26) === length);
    const from = local + 30 + length + u16(local + 28);
    check(from + packed <= directory && decoder.decode(bytes.subarray(local + 30, local + 30 + length)) === name);
    check((method !== 0 || packed === size) && ((flags & 8) ||
      (u32(local + 14) === crc && u32(local + 18) === packed && u32(local + 22) === size)));
    total += size;
    check(total <= 32 * 1024 * 1024 && size <= maxBytes, 'This document expands beyond the example’s size limits.');
    parts.set(name, { local, from, packed, size, crc, method });
    cursor = next;
  }
  check(cursor === end);
  let last = 0;
  for (const part of Array.from(parts.values()).sort((a, b) => a.local - b.local)) {
    check(part.local >= last);
    last = part.from + part.packed;
  }
  return {
    names: [...parts.keys()],
    async read(name, limit = maxBytes) {
      const part = parts.get(name);
      check(part);
      const { from, packed, size, crc, method } = part;
      check(size <= limit, 'A document part is too large. Try a shorter file or smaller pictures.');
      const compressed = bytes.subarray(from, from + packed);
      const output = method ? await inflate(compressed, size) : compressed;
      check(output.length === size);
      let value = 0xffffffff;
      for (const byte of output) value = checksums[(value ^ byte) & 255] ^ (value >>> 8);
      check(((value ^ 0xffffffff) >>> 0) === crc);
      return output;
    },
  };
}

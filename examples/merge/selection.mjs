// SPDX-License-Identifier: MIT
// Shared limits apply to the files before selection. A range cannot make a
// very large document cheaper to parse.
export const limits = Object.freeze({ files: 10, pages: 200, bytes: 24 * 1024 ** 2, label: 48 });

export function checkSizes(sizes) {
  if (!sizes.length || sizes.length > limits.files) throw new RangeError('Choose 1 to 10 PDF files.');
  if (sizes.some(n => !Number.isInteger(n) || n < 1)) throw new RangeError('Remove empty files.');
  if (sizes.reduce((a, b) => a + b, 0) > limits.bytes) throw new RangeError('Choose up to 24 MiB in total.');
}

/** Turn one-based page numbers into zero-based indices in the requested order. */
export function selectPages(range = '', count) {
  if (!Number.isInteger(count) || count < 1 || count > limits.pages) {
    throw new RangeError('Choose a PDF with 1 to 200 pages.');
  }
  if (typeof range !== 'string' || range.length > 1000) throw new RangeError('Use a shorter page list.');
  if (!range.trim()) return Array.from({ length: count }, (_, i) => i);
  const pages = new Set();
  for (const part of range.split(',')) {
    const match = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(part.trim());
    if (!match) throw new RangeError('Use page numbers or ranges such as 3, 1-2.');
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    if (Math.min(from, to) < 1 || Math.max(from, to) > count) {
      throw new RangeError(count === 1 ? 'This file has only page 1.' : `Choose pages from 1 to ${count}.`);
    }
    const step = from > to ? -1 : 1;
    for (let i = from; ; i += step) {
      if (pages.has(i - 1)) throw new RangeError(`Page ${i} appears twice in this file.`);
      pages.add(i - 1);
      if (i === to) break;
    }
  }
  return [...pages];
}

function label(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > limits.label || /[\x00-\x1f]/.test(text)) {
    throw new RangeError('Use 1 to 48 characters for each title.');
  }
  return text.trim();
}

/** Plan output positions before rendering. Destinations are one-based. */
export function plan(parts, title) {
  const indexed = title !== null;
  if (indexed) title = label(title);
  let next = indexed ? 2 : 1;
  let count = 0;
  const sections = parts.map(({ pages, range, name }, index) => {
    try {
      const indices = selectPages(range, pages);
      count += pages;
      if (count > limits.pages) throw new RangeError('Choose at most 200 source pages in total.');
      const start = next;
      next += indices.length;
      return { indices, start, name: indexed ? label(name) : '' };
    } catch (error) {
      throw new RangeError(`File ${index + 1}: ${error.message}`);
    }
  });
  return { title, sections, total: next - 1 };
}

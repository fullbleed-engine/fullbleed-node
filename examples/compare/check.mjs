// SPDX-License-Identifier: MIT
import { mkdir, open, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { renderPdf } from 'fullbleed';
import { checkFile } from './compare.js';
import { inspect, openPdf, pagePairs, release } from './raster.js';
import { report, review, summary } from './report.js';
import { pageLabel } from './pairing.js';

const usage = 'node check.mjs ORIGINAL.pdf REVISION.pdf [--out NEW_DIRECTORY] [--pairing content|number] [--tolerance 0..255]';

async function load(path, signal, getDocument, resources) {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw Error('Choose a regular PDF file.');
    checkFile(stat);
    const bytes = new Uint8Array(stat.size);
    let offset = 0;
    while (offset < stat.size) {
      const { bytesRead } = await handle.read(bytes, offset, stat.size - offset);
      if (!bytesRead) throw Error('The file changed during the comparison.');
      offset += bytesRead;
    }
    const file = { name: basename(path), size: stat.size };
    const doc = await openPdf({ ...file, arrayBuffer: () => bytes.buffer }, signal, getDocument, resources);
    return { file, doc };
  } finally {
    await handle.close();
  }
}

function preview(image, createCanvas) {
  const scale = Math.min(1, 920 / Math.max(image.width, image.height));
  const small = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  small.getContext('2d').drawImage(image, 0, 0, small.width, small.height);
  return new Uint8Array(small.toBuffer('image/jpeg', 96));
}

// Local rendering only. Use the PDF.js resources from this project's lockfile.
export async function check(paths, { pairing = 'content', tolerance = '16', out } = {}) {
  if (paths.length !== 2 || !paths.every(Boolean) || !['content', 'number'].includes(pairing) ||
      !/^(0|[1-9]\d{0,2})$/.test(tolerance) || +tolerance > 255 || out === '') throw Error(usage);
  process.env.DISABLE_SYSTEM_FONTS_LOAD = '1';
  const { createCanvas } = await import('@napi-rs/canvas');
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const root = import.meta.resolve('pdfjs-dist/package.json');
  const folder = name => fileURLToPath(new URL(name + '/', root)).replaceAll('\\', '/');
  const resources = {
    verbosity: 0, useWorkerFetch: false, cMapUrl: folder('cmaps'), standardFontDataUrl: folder('standard_fonts'),
    wasmUrl: folder('wasm'), iccUrl: folder('iccs'),
  };
  const signal = new AbortController().signal;
  const files = [], docs = [], pages = [], images = new Map();
  try {
    for (const path of paths) {
      const { file, doc } = await load(path, signal, getDocument, resources);
      files.push(file);
      docs.push(doc);
    }
    for (const position of await pagePairs(docs, pairing, signal, createCanvas)) {
      const view = await inspect(docs, position, +tolerance, signal, createCanvas);
      try {
        pages.push(view.result);
        if (out && view.result.status !== 'Same') images.set(position.number, preview(view.changes, createCanvas));
      } finally {
        release(view);
      }
    }
  } finally {
    await Promise.all(docs.map(doc => doc.close()));
  }
  const data = review(files, pages, +tolerance, pairing);
  if (out) {
    const pdf = await report(data, images, opts => renderPdf({ timeoutMs: 60000, ...opts }), signal);
    await mkdir(out);
    await writeFile(join(out, 'comparison.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    await writeFile(join(out, 'comparison.pdf'), pdf, { flag: 'wx' });
  }
  return data;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  // Reserve 1 for a completed comparison. Bad inputs, rendering errors and
  // failed writes are distinct, including an existing output directory.
  process.exitCode = 2;
  try {
    const { positionals, values } = parseArgs({ allowPositionals: true, options: {
      out: { type: 'string' }, tolerance: { type: 'string' }, pairing: { type: 'string' }, help: { type: 'boolean' },
    } });
    if (values.help) {
      console.log(usage);
      process.exitCode = 0;
    } else {
      const { pages } = await check(positionals, values);
      console.log(summary(pages));
      const changed = pages.filter(page => page.status !== 'Same');
      for (const page of changed) console.log(pageLabel(page), page.status, page.changedPixels, 'pixels');
      process.exitCode = changed.length ? 1 : 0;
    }
  } catch (error) {
    console.error('Comparison failed.', error.message);
  }
}

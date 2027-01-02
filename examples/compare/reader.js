// SPDX-License-Identifier: MIT
import { getDocument, GlobalWorkerOptions } from './pdf.js';
import { openPdf } from './raster.js';

const url = path => new URL(path, import.meta.url).href;
GlobalWorkerOptions.workerSrc = url('pdf.worker.js');

export function open(file, signal) {
  return openPdf(file, signal, getDocument, {
    cMapUrl: url('cmaps/'), standardFontDataUrl: url('standard_fonts/'),
    iccUrl: url('iccs/'), wasmUrl: url('wasm/'),
  });
}

export function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

export function scaled(image, bound) {
  const scale = Math.min(1, bound / Math.max(image.width, image.height));
  const reduced = canvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const context = reduced.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, reduced.width, reduced.height);
  return reduced;
}

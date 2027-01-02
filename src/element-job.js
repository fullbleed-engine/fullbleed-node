// SPDX-License-Identifier: MIT
import { FullbleedError, prepareElement } from 'fullbleed/browser';
import { elementTools } from './element.js';

export const tools = elementTools(message => { throw new FullbleedError('INVALID_INPUT', message); });

// Options objects and refs may be created inline. Compare committed inputs,
// not the identity of the options bag. Treat supplied binary data as immutable.
export function snapshot(element, { assetBaseUrl = '/fullbleed/', fileName = 'document.pdf', copyStyles, copyCanvas, copyFormValues, ...options }) {
  const { html, css } = prepareElement(element, { assets: options.assets, css: options.css, copyStyles, copyCanvas, copyFormValues });
  return { element, html, assetBaseUrl: String(assetBaseUrl), fileName, options: { ...options, css } };
}

export function unchanged(a, b) {
  if (a.element !== b.element || a.html !== b.html || a.assetBaseUrl !== b.assetBaseUrl ||
      a.fileName !== b.fileName) return false;
  const { assets: left = {}, fonts: before = [], ...opts } = a.options;
  const { assets: right = {}, fonts: after = [], ...next } = b.options;
  return Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(key => left[key] === right[key]) &&
    before.length === after.length && before.every((font, i) => font === after[i] ||
      (font.data && font.data === after[i]?.data && font.name === after[i]?.name)) &&
    Object.keys(opts).length === Object.keys(next).length &&
    Object.keys(opts).every(key => Object.is(opts[key], next[key]));
}

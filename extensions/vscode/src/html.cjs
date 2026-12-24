// SPDX-License-Identifier: MIT
'use strict';

const { deflateSync, inflateSync } = require('node:zlib');
const prefix = 'https://docs.fullbleed.dev/playground/#code-v1-';
const maxPayload = 48 * 1024;
const maxLink = 8000;

function validate(html, css) {
  if (!html.trim()) throw new Error('Start writing HTML to see the printed pages.');
  if (Buffer.byteLength(html) > 200 * 1024) throw new Error('Use up to 200 KiB of HTML per document.');
  if (typeof css !== 'string' || Buffer.byteLength(css) > 32 * 1024) {
    throw new Error('Use up to 32 KiB of linked CSS.');
  }
}

// Pass source to the same static renderer as the playground. Do not insert
// it into the webview, walk the directory or resolve URLs from the document.
function prepareHtml(html, { css = '', images = {}, font }) {
  validate(html, css);
  const assets = {};
  for (const [name, bytes] of Object.entries(images)) {
    // Render inputs live under assets/. Avoid assets/assets/ for a saved project.
    const key = name.replace(/^assets\//, '');
    if (Object.hasOwn(assets, key)) throw new Error('Two images have the same asset path. Choose one.');
    assets[key] = bytes;
  }
  const document = { html, css, assets };
  if (font) {
    const key = /\.otf$/i.test(font.name) ? 'body.otf' : 'body.ttf';
    document.fonts = [{ name: key, data: font.data }];
    document.defaultStyles = false;
    document.css = `@font-face { font-family: LocalBody; src: url("assets/${key}"); }\nbody { font-family: LocalBody; }\n` + css;
  }
  return { document, skippedImages: 0 };
}

// The versioned format is documented in fullbleed-engine/docs/playground.
// Links contain only the two editor buffers, never file paths or settings.
function playgroundLink(html, { css = '', images = {}, font }) {
  if (font || Object.keys(images).length) {
    throw new Error('A link cannot include local files. Clear images and fonts first or share the PDF.');
  }
  validate(html, css);
  const payload = Buffer.from(JSON.stringify([html, css]));
  const tooLarge = 'Too much source for a link. Shorten the example or save a PDF.';
  if (payload.length > maxPayload) throw new Error(tooLarge);
  const url = prefix + deflateSync(payload).toString('base64url');
  if (url.length > maxLink) throw new Error(tooLarge);
  return url;
}

// Decode locally. Bound both the pasted text and the inflated UTF-8 bytes,
// and never include pasted source or a JSON parser excerpt in a diagnostic.
function readPlaygroundLink(link) {
  if (typeof link === 'string' && link.length <= maxLink && link.startsWith(prefix)) {
    const code = link.slice(prefix.length);
    try {
      const bytes = Buffer.from(code, 'base64url');
      if (code && bytes.toString('base64url') === code) {
        const { buffer, engine } = inflateSync(bytes, { maxOutputLength: maxPayload, info: true });
        const pair = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
        if (engine.bytesWritten === bytes.length && Array.isArray(pair) && pair.length === 2 &&
            pair.every(value => typeof value === 'string')) {
          const [html, css] = pair;
          validate(html, css);
          return { html, css };
        }
      }
    } catch {
      // A broken, invalid or oversized example gets the same safe error.
    }
  }
  throw new Error('Paste a complete Fullbleed link from Copy link in the playground (up to 8,000 characters).');
}

module.exports = { prepareHtml, playgroundLink, readPlaygroundLink };

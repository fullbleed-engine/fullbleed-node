// SPDX-License-Identifier: MIT
import { readFile, writeFile } from 'node:fs/promises';
import MarkdownIt from 'markdown-it/browser';
import { renderPdf } from 'fullbleed';
import { documentHtml } from './document.mjs';

const read = path => readFile(new URL(path, import.meta.url));
const source = (await read('document.md')).toString('utf8');
const css = (await read('print.css')).toString('utf8');
const { pictures, font, diagrams, math } = JSON.parse(await read('assets.json'));
const plugin = diagrams === true ? (await import('./diagrams.mjs')).mermaidFences : undefined;
const equations = math === true ? (await import('./math.mjs')).equations : undefined;
const { html, used, skipped } = documentHtml(MarkdownIt, source, pictures, plugin, equations);
if (skipped) console.warn('Unattached or remote images printed as labels:', skipped);
const assets = {};
for (const path of used) assets[path] = await read(path);
if (font && !/^body\.(ttf|otf)$/.test(font)) throw new Error('Unexpected font name.');
const fonts = font ? [{ name: font, data: await read(font) }] : [];
const result = await renderPdf({
  html, css, assets, fonts, defaultStyles: false, maxPages: 20,
  timeoutMs: 45_000, isolation: 'process',
});
await writeFile(new URL('document.pdf', import.meta.url), result.pdf);
console.log('Wrote document.pdf with', result.pages, 'page(s).');

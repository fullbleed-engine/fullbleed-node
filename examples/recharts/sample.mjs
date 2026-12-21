// SPDX-License-Identifier: MIT
import { readFile, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';

// Run beside the trusted HTML saved from the demo. The chart is already SVG.
const html = await readFile('cycling.html', 'utf8');
const { pdf } = await renderPdf({ html, maxPages: 1 });
await writeFile('cycling.pdf', pdf, { flag: 'wx' });

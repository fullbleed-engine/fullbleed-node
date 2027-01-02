// SPDX-License-Identifier: MIT
import { mkdir, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { css, estimate } from './estimate.js';

export async function samples(folder) {
  await mkdir(folder, { recursive: true });
  for (const name of ['original', 'revision', 'insert']) {
    const html = estimate(name === 'revision', name === 'insert');
    const { pdf, pages, missingGlyphs } = await renderPdf({ html, css });
    if (pages !== (name === 'insert' ? 4 : 3) || missingGlyphs !== 0) throw Error(`Check sample layout (${pages} pages, ${missingGlyphs} missing glyphs)`);
    await writeFile(`${folder}/${name}.pdf`, pdf);
  }
}
if (process.argv[1] && (await import('node:url')).pathToFileURL(process.argv[1]).href === import.meta.url) {
  await samples('revisions');
  console.log('Saved original.pdf, revision.pdf and insert.pdf in revisions/');
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { prepareQuill } from 'fullbleed/quill';
import { layout } from './layout.js';

const file = process.argv[2] ?? 'workshop.json';
const draft = JSON.parse(await readFile(file, 'utf8'));
const { maxPages, ...options } = layout;
const job = prepareQuill(draft, options);
const result = await renderPdf({ ...job, previewDpi: 96, maxPages });

await mkdir('output', { recursive: true });
await writeFile('output/handout.pdf', result.pdf);
for (const [index, data] of result.previews.entries()) {
  await writeFile(`output/page-${index + 1}.png`, data);
}
console.log(`output/handout.pdf · ${result.pages} page(s)`);

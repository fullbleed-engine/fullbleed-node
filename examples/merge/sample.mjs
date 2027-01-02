// SPDX-License-Identifier: MIT
import { renderPdf } from 'fullbleed';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { landscape } from './cover.mjs';
import { mergePdfs } from './merge.mjs';

export async function samples() {
  const css = `@page { size: 612pt 792pt; margin: 0 }
    body { margin: 0; font: 14pt Inter; color: #123d37 }
    article { padding: 42pt 44pt; }
    .next { page-break-before: always }
    h1 { margin: 20pt 0; font: 37pt 'DM Serif Display' }
    h2 { margin: 24pt 0 6pt; font: 21pt 'DM Serif Display' }
    p { line-height: 1.5; margin: 4pt 0; }
    .tag { color: #a14724; font: bold 10pt Inter;
           border-top: 1.4pt solid #123d37; padding-top: 10pt; }
    .art svg { width: 612pt; height: 150pt }
    .fact { background: #dbede0; padding: 14pt 18pt; margin-top: 24pt }
    .item { padding: 14pt 0; border-top: 0.6pt solid #a7baac }
  `;
  const heading = n => `<p class="tag">HEADLANDS   /   FIELD GUIDE &nbsp; &nbsp; ${n}</p>`;
  const intro = `<div class="art">${landscape()}</div>
    <article>${heading('01')}<h1>Walk the headlands</h1>
    <p>Follow the edge of the forest to the old lookout. The last bend opens onto a cove of dark rock and pale, windblown grass.</p>
    <h2>The cedar path</h2>
    <p>The first stretch is sheltered. A fallen log marks the point where you can hear the surf through the trees.</p>
    <h2>Long Point</h2>
    <p>Look west from the bench. From here the headlands line up like a row of folded paper.</p>
    <p class="fact">Field exercise &nbsp; / &nbsp; Sketch the outline of the distant coast.</p></article>
    <article class="next">${heading('02')}<h1>Notes from the lookout</h1>
    <p>A morning survey from the bench at Long Point.</p>
    <h2>07:15 &nbsp; / &nbsp; Low cloud</h2><p>The sea and sky meet in a band of pearl grey. Two cormorants skim the surface just below the cliff.</p>
    <h2>08:30 &nbsp; / &nbsp; First light</h2><p>The mist lifts in patches. The first strip of sunlight falls across the far end of the beach.</p>
    <h2>09:40 &nbsp; / &nbsp; A west wind</h2><p>The grasses bend in waves and the swell turns silver. A small fishing boat crosses the mouth of the cove.</p></article>`;
  const map = `<article>${heading('03')}<h1>The coastal loop</h1>
    <svg width="698" height="272" viewBox="0 0 524 204" xmlns="http://www.w3.org/2000/svg">
      <rect width="524" height="204" fill="#a9d3cb"/>
      <path d="M0 0H417L360 28L461 45L428 96L315 137L360 175L235 204H0Z" fill="#e9e7ca"/>
      <path d="M0 0H242L197 36L306 79L198 126L230 175L41 204H0Z" fill="#89b395"/>
      <path d="M63 138L112 55L213 76L281 44L379 73L306 103L235 157L134 123Z"
        fill="none" stroke="#173f36" stroke-width="4" stroke-linejoin="round"/>
      ${[[63,138],[281,44],[379,73],[235,157]].map(([x,y]) =>
        `<circle cx="${x}" cy="${y}" r="8" fill="#ff814e" stroke="#123d37" stroke-width="2"/>`).join('')}
    </svg><p>Trailhead &nbsp; / &nbsp; Cedar path &nbsp; / &nbsp; Long Point &nbsp; / &nbsp; Meadow</p></article>`;
  const journal = `<article>${heading('04')}<h1>Along the forest edge</h1>
    <p>Four plants recorded on the walk back through the meadow.</p>
    <h2>Salal</h2><p class="item">Glossy oval leaves form a dark green carpet under the cedars.</p>
    <h2>Yarrow</h2><p class="item">Look for clusters of white flowers above fernlike leaves.</p>
    <h2>Shore pine</h2><p class="item">The salt wind has bent the branches away from the water.</p>
    <h2>Sword fern</h2><p class="item">Long, arching fronds follow the damp edge of the stream.</p></article>`;
  const parts = [];
  for (const [name, file, html, size] of [
    ['Trail notes', 'trail.pdf', intro, '612pt 792pt'],
    ['Route map', 'map.pdf', map, '612pt 432pt'],
    ['Plant journal', 'journal.pdf', journal, '612pt 792pt'],
  ]) {
    const { pdf } = await renderPdf({ html, css: css + `@page { size: ${size} }` });
    parts.push({ name, file, bytes: pdf });
  }
  return parts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { pdf, total } = await mergePdfs(await samples(), { title: 'Pacific Headlands', renderPdf });
  await writeFile('result.pdf', pdf, { flag: 'wx' });
  console.log(`Saved result.pdf (${total} pages)`);
}

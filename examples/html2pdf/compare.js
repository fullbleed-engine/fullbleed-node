// SPDX-License-Identifier: MIT
const $ = selector => document.querySelector(selector);
const term = $('#term');
const choices = [...document.querySelectorAll('.suggestions button')];
const panels = [$('#html2pdf'), $('#fullbleed')];
const live = $('#status');

function matches(lines, query) {
  const hits = [];
  if (!query) return hits;
  for (const [line, boxes] of lines) {
    const text = line.toLowerCase();
    for (let i = text.indexOf(query); i !== -1; i = text.indexOf(query, i + query.length)) {
      const part = boxes.slice(i, i + query.length);
      // A space between separate text runs can have a zero-sized box.
      const ink = part.filter(([l, t, r, b]) => r > l && b > t);
      if (!ink.length) continue;
      const left = Math.min(...ink.map(b => b[0]));
      const top = Math.min(...ink.map(b => b[1]));
      const right = Math.max(...ink.map(b => b[2]));
      const bottom = Math.max(...ink.map(b => b[3]));
      hits.push([left, top, right - left, bottom - top]);
    }
  }
  return hits;
}

function mark([x, y, width, height]) {
  const box = document.createElement('i');
  box.style.left = `${x * 100}%`;
  box.style.top = `${y * 100}%`;
  box.style.width = `${width * 100}%`;
  box.style.height = `${height * 100}%`;
  return box;
}

function compare({ reference, renderer, button, files }) {
  let page = 0;
  const total = files.fullbleed.pages.length;
  $('#build').textContent = `html2pdf.js ${reference} · Fullbleed engine ${renderer} · Offline button ${button}`;
  function update(jump) {
    const query = term.value.trim().toLowerCase();
    const hits = panels.map(panel => files[panel.id].pages.map(p => matches(p.lines, query)));
    if (jump && query) {
      const first = hits[1].findIndex(row => row.length);
      if (first !== -1) page = first;
    }
    for (const choice of choices) {
      choice.setAttribute('aria-pressed', String(choice.textContent.toLowerCase() === query));
    }
    const status = [`Page ${page + 1} of ${total}`];
    $('#number').textContent = status[0];
    $('#prev').disabled = page === 0;
    $('#next').disabled = page === total - 1;
    panels.forEach((panel, i) => {
      const file = files[panel.id];
      const label = panel.querySelector('h2').textContent;
      const count = hits[i].reduce((sum, row) => sum + row.length, 0);
      const here = hits[i][page].length;
      const result = panel.querySelector('.count');
      result.textContent = query ? `${count} ${count === 1 ? 'match' : 'matches'}` : '';
      result.classList.toggle('hits', count > 0);
      const img = panel.querySelector('img');
      const url = `${panel.id}-${page + 1}.png`;
      if (img.getAttribute('src') !== url) img.src = url;
      img.alt = `Page ${page + 1} from ${label}, ${page ? 'studio notes' : 'workshop pass'}`;
      panel.querySelector('.size').textContent = `${total} pages · ${Math.round(file.size / 1000)} kB`;
      panel.querySelector('.marks').replaceChildren(...hits[i][page].map(mark));
      const lines = file.pages[page].lines;
      $(i ? '#right-text' : '#left-text').textContent =
        lines.map(([line]) => line).join('\n') || 'No text extracted.';
      if (query) status.push(`${label} found ${count} in the PDF, ${here} on this page`);
    });
    live.textContent = status.join('. ');
  }

  term.disabled = false;
  term.addEventListener('input', () => update(true));
  for (const button of choices) {
    button.disabled = false;
    button.addEventListener('click', () => {
      term.value = button.textContent;
      update(true);
    });
  }
  $('#prev').addEventListener('click', () => { if (page > 0) { page--; update(false); } });
  $('#next').addEventListener('click', () => { if (page < total - 1) { page++; update(false); } });
  update(true);
}

fetch('results.json').then(response => {
  if (!response.ok) throw new Error('No comparison data');
  return response.json();
}).then(compare).catch(() => {
  live.classList.remove('sr');
  live.textContent = 'Search could not load. Download either PDF to check it in your reader.';
});

const copy = $('#copy');
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('.sample code').textContent);
      copy.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('.sample code'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = 'Selected';
    }
    setTimeout(() => { copy.textContent = 'Copy code'; }, 2500);
  });
}

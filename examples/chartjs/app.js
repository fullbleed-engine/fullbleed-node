// SPDX-License-Identifier: MIT
import Chart from 'chart.js/auto';
import { downloadPdf, getNoticesUrl } from 'fullbleed/download';
import { sample, parseWeek, format, report } from './model.mjs';
import css from './report.css?raw';
import './report.css';

const find = id => document.getElementById(id);
const save = find('save');
const status = find('status');
const paper = document.querySelector('.paper');
const fields = ['name', 'title', 'start', 'first', 'second'].map(find);
find('licenses').href = getNoticesUrl();
if (import.meta.env.MODE === 'hosted') {
  find('source').href = './chartjs-starter.zip';
  find('source').download = 'chartjs-starter.zip';
}

let active = null;
let current = null;
const inputs = sample.rows.map(values => {
  const line = document.createElement('div');
  line.append(document.createElement('span'));
  find('counts').append(line);
  return values.map(() => {
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.required = true;
    input.pattern = '[0-9]{1,4}';
    line.append(input);
    return input;
  });
});

const chart = new Chart(document.querySelector('.plot'), {
  type: 'bar',
  data: {
    datasets: ['#08675f', '#ee7845'].map(color => ({
      data: [], backgroundColor: color, categoryPercentage: 0.61, barPercentage: 1, borderRadius: 4,
    })),
  },
  options: {
    animation: false, responsive: false, devicePixelRatio: 2, events: [],
    plugins: { legend: { display: false } },
    scales: {
      x: { stacked: true, display: false, offset: true },
      y: { stacked: true, beginAtZero: true, ticks: { display: false, maxTicksLimit: 5 },
           grid: { color: '#dbe6e2', drawTicks: false }, border: { display: false } },
    },
  },
});

function cells(row, title, values, heading = false) {
  const label = document.createElement('th');
  label.scope = heading ? 'col' : 'row';
  label.textContent = title;
  if (!heading && title.length > 6) label.className = 'compact';
  row.replaceChildren(label);
  for (const value of values) {
    const cell = document.createElement(heading ? 'th' : 'td');
    if (heading) cell.scope = 'col';
    cell.textContent = value;
    row.append(cell);
  }
}

function paint(data) {
  const { labels, days, columns, totals, total, average, peak, name, title, range, note } = data;
  for (const [i, row] of inputs.entries()) {
    row[0].parentElement.firstElementChild.textContent = days[i];
    row.forEach((input, k) => input.setAttribute('aria-label', days[i] + ' ' + labels[k]));
  }
  const text = { left: labels[0], a: labels[0], right: labels[1], b: labels[1], company: name,
    headline: title, range: range.toUpperCase(), total: format(total), average: format(average),
    peak, insight: note, caption: name + '  /  ' + range };
  for (const [id, value] of Object.entries(text)) find(id).textContent = value;
  find('headline').className = title.length > 19 ? 'short' : title.length > 14 ? 'medium' : '';
  chart.data.labels = days;
  columns.forEach((values, i) => chart.data.datasets[i].data = values);
  chart.update('none');
  cells(find('days'), 'Series', days, true);
  find('series').replaceChildren();
  [...columns, totals].forEach((values, i) => cells(find('series').insertRow(), labels[i] ?? 'Total', values.map(format)));
}

function update() {
  active?.abort();
  const [name, title, start, ...series] = fields.map(el => el.value);
  try {
    current = report({ name, title, start, series, rows: inputs.map(row => row.map(input => input.value)) });
    paint(current);
    status.textContent = active ? 'Report changed. Download again for the new figures.' : '';
  } catch (error) {
    current = null;
    status.textContent = error.message + ' The preview shows the last valid values.';
  }
  save.disabled = !current || !!active;
}

function fill(rows) {
  rows.forEach((row, i) => row.forEach((n, j) => { inputs[i][j].value = n; }));
  update();
}
function reset() {
  const defaults = [sample.name, sample.title, sample.start, ...sample.series];
  fields.forEach((el, i) => { el.value = defaults[i]; });
  fill(sample.rows);
}

find('counts').addEventListener('paste', event => {
  const text = event.clipboardData?.getData('text/plain');
  if (!text || !/[\t\r\n]/.test(text)) return;
  event.preventDefault();
  try { fill(parseWeek(text)); }
  catch (error) { status.textContent = error.message + ' No counts were changed.'; }
});
document.querySelector('aside').addEventListener('input', update);
find('reset').addEventListener('click', reset);
find('clear').addEventListener('click', () => fill(sample.rows.map(() => [0, 0])));
new ResizeObserver(() => {
  paper.style.setProperty('--fit', String(Math.min(1, paper.clientWidth / 816)));
}).observe(paper);
reset();

save.addEventListener('click', async () => {
  if (active || !current) return;
  const job = active = new AbortController();
  save.disabled = true;
  status.textContent = 'Preparing PDF…';
  try {
    await downloadPdf(find('report'), {
      fileName: 'week-' + current.start + '.pdf',
      copyCanvas: true,
      css,
      maxPages: 1,
      signal: job.signal,
    });
    status.textContent = 'Download requested.';
  } catch (error) {
    if (!job.signal.aborted) status.textContent = error.message;
  } finally {
    active = null;
    save.disabled = !current;
  }
});

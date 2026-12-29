import { downloadPdf, renderElement, getNoticesUrl } from 'fullbleed/download';
import css from './estimate.css?raw';

const form = document.querySelector('form');
const template = document.querySelector('#estimate');
const button = document.querySelector('.save');
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const total = document.querySelector('#amount');
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const date = new Intl.DateTimeFormat('en-US', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
document.querySelector('#credits').href = getNoticesUrl();

function fillEstimate() {
  const { studio, client, reference, issue, project, hours, rate } = form.elements;
  const amount = Math.round(rate.valueAsNumber * 100) * hours.valueAsNumber;
  const fields = {
    studio: studio.value.trim(), client: client.value.trim(),
    reference: reference.value.trim(), project: project.value.trim(),
    issue: date.format(new Date(issue.value + 'T00:00:00Z')),
    hours: hours.value, rate: usd.format(rate.valueAsNumber),
    total: usd.format(amount / 100),
  };
  // Keep the template trusted. Insert all form entries as text.
  for (const field of template.content.querySelectorAll('[data-field]')) {
    field.textContent = fields[field.dataset.field];
  }
  total.textContent = fields.total;
  preview.alt = `${fields.reference} for ${fields.client}. ${fields.project}, ${fields.hours} hours, ${fields.total}.`;
}

let pending;
let timer;
let ready = false;
function message(text) {
  status.textContent = text;
  button.disabled = !ready;
  preview.parentElement.setAttribute('aria-busy', String(!ready && !preview.hidden));
}

function refresh() {
  clearTimeout(timer);
  pending?.abort();
  ready = false;
  for (const field of form.querySelectorAll('input:not([type])')) {
    field.setCustomValidity(field.value.trim() ? '' : 'Please enter a value.');
  }
  // A browser without a date picker can expose this field as plain text.
  const { issue } = form.elements;
  const parsed = new Date(issue.value + 'T00:00:00Z');
  const valid = Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === issue.value &&
    issue.value >= '1900-01-01' && issue.value <= '9999-12-31';
  issue.setCustomValidity(valid ? '' : 'Use a date in YYYY-MM-DD format.');
  if (!form.checkValidity()) {
    total.textContent = '—';
    preview.hidden = true;
    message('Check the fields before saving your PDF.');
    return;
  }
  fillEstimate();
  const job = pending = new AbortController();
  message('Preparing preview…');
  timer = setTimeout(async () => {
    try {
      // Rasterize the actual printed page. The browser UI has its own CSS.
      const { previews } = await renderElement(template, { css, previewDpi: 144, maxPages: 1, signal: job.signal });
      if (job.signal.aborted) return;
      const image = new Blob([previews[0]], { type: 'image/png' });
      if (preview.src) URL.revokeObjectURL(preview.src);
      preview.src = URL.createObjectURL(image);
      preview.hidden = false;
      ready = true;
      message('Your entries stay on this device.');
    } catch (error) {
      if (job.signal.aborted) return;
      preview.hidden = true;
      message(error.code === 'PAGE_LIMIT' ? 'Shorten the text to fit on one page.' : error.message);
    }
  }, 300);
}

form.addEventListener('input', refresh);
document.querySelector('.reset').addEventListener('click', () => {
  form.reset();
  refresh();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready) return;
  ready = false;
  button.disabled = true;
  status.textContent = 'Preparing download…';
  const job = pending = new AbortController();
  try {
    await downloadPdf(template, {
      fileName: 'estimate.pdf', css, maxPages: 1, signal: job.signal,
    });
    if (job.signal.aborted) return;
    ready = true;
    message('Download requested. You can edit the fields and save again.');
  } catch (error) {
    if (job.signal.aborted) return;
    ready = true;
    message(error.message);
  }
});

refresh();

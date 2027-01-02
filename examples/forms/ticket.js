// SPDX-License-Identifier: MIT
const ticket = document.querySelector('#ticket');
const save = document.querySelector('#save');
const pages = document.querySelector('#pages');
const message = document.querySelector('#status');
const css = document.querySelector('#print').textContent;

// One snapshot gives us a preview and the exact PDF to save.
function capture() {
  return Fullbleed.prepareElement(ticket, { copyFormValues: true, css });
}

let revision = 0;
let timer, active, ready;
let urls = [];

function refresh() {
  const id = ++revision;
  clearTimeout(timer);
  active?.abort();
  ready = null;
  save.disabled = true;
  pages.setAttribute('aria-busy', 'true');
  message.textContent = 'Updating preview…';
  timer = setTimeout(async () => {
    try {
      if (!ticket.checkValidity() || !ticket.elements.bike.value.trim()) {
        throw new Error('Enter the bike name to print this ticket.');
      }
      if (!window.Fullbleed) throw new Error('Open the complete starter folder, including fullbleed.js.');
      const input = capture();
      active = new AbortController();
      const result = await Fullbleed.renderPdf({ ...input, previewDpi: 144, signal: active.signal });
      if (id !== revision) return;
      if (input.html !== capture().html) return refresh();
      const images = result.previews.map((bytes, index) => {
        const img = new Image();
        img.alt = `Ticket preview, page ${index + 1} of ${result.pages}`;
        img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
        return img;
      });
      pages.replaceChildren(...images);
      urls.forEach(url => URL.revokeObjectURL(url));
      urls = images.map(img => img.src);
      ready = { html: input.html, result };
      message.textContent = `${result.pages} ${result.pages === 1 ? 'page' : 'pages'} · Ready to save`;
      save.disabled = false;
    } catch (error) {
      if (id !== revision) return;
      pages.replaceChildren();
      message.textContent = error.code === 'MISSING_GLYPHS'
        ? 'A character needs a different font. Edit the text and try again.'
        : error.message || 'Could not create the ticket. Reset the form to try again.';
    } finally {
      if (id === revision) pages.setAttribute('aria-busy', 'false');
    }
  }, 220);
}

ticket.addEventListener('input', event => {
  if (event.target.matches('[data-fullbleed-value]')) refresh();
});
ticket.addEventListener('reset', refresh);
ticket.addEventListener('submit', event => event.preventDefault());
save.addEventListener('click', () => {
  // Programmatic changes may not fire input events.
  if (!ready || capture().html !== ready.html) return refresh();
  Fullbleed.download(ready.result, 'repair-ticket.pdf');
  message.textContent = 'Download started · repair-ticket.pdf';
});
refresh();

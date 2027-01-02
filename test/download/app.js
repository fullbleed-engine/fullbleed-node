import { downloadPdf, renderElement, renderPdf, getNoticesUrl, FullbleedError, version } from 'fullbleed/download';

import { downloadQuillPdf } from 'fullbleed/quill';
import { downloadTiptapPdf } from 'fullbleed/tiptap';

const order = document.querySelector('#order');
const status = document.querySelector('#status');
const css = '@page { size: 112mm 70mm; margin: 8mm; } h1 { font-family: "DM Serif Display"; }';
const options = { fileName: 'order.pdf', copyStyles: true, css, previewDpi: 72 };

window.check = { version, notices: getNoticesUrl(), async run(mode) {
  try {
    if (mode === 'quill' || mode === 'quill-stale') {
      let title = 'Session 04';
      const editor = { getContents: () => ({ ops: [
        { insert: title }, { insert: '\n', attributes: { align: 'right' } },
      ] }) };
      const job = downloadQuillPdf(editor, { fileName: 'quill.pdf', paper: 'Letter' });
      if (mode === 'quill-stale') title = 'Session 05';
      return (await job).pages;
    }
    if (mode === 'editor' || mode === 'editor-stale') {
      let label = 'Proof 2514';
      const editor = { getJSON: () => ({ type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: label }] },
      ] }) };
      const job = downloadTiptapPdf(editor, { fileName: 'draft.pdf', paper: 'Letter' });
      if (mode === 'editor-stale') label = 'New text';
      return (await job).pages;
    }
    if (mode === 'canvas' || mode === 'canvas-stale') {
      const canvas = document.createElement('canvas');
      canvas.width = 208;
      canvas.height = 48;
      canvas.style.width = '104px';
      order.append(canvas);
      try {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#1c8e81';
        ctx.fillRect(0, 0, 208, 48);
        const job = downloadPdf(order, { fileName: 'chart.pdf', css, copyCanvas: true });
        if (mode === 'canvas-stale') ctx.clearRect(0, 0, 8, 8);
        return (await job).pages;
      } finally { canvas.remove(); }
    }
    if (mode === 'form' || mode === 'form-stale') {
      const form = document.createElement('form');
      form.innerHTML = '<p>Bike <input data-fullbleed-value value="Original"></p>' +
        '<p>Pickup <select data-fullbleed-value><option>Original</option>' +
        '<option value="Private" label="Saturday">Code</option></select></p>' +
        '<p>Notes <textarea data-fullbleed-value>Original</textarea></p>' +
        '<p>Ready <input type="checkbox" data-fullbleed-value></p>' +
        '<input value="Private"><input data-fullbleed-value type="password" value="Private">';
      order.after(form);
      try {
        const [bike, pickup, notes, ready, internal] = form.elements;
        bike.value = 'Orbit 42';
        pickup.selectedIndex = 1;
        notes.value = 'A & B\n<care>';
        ready.checked = true;
        const job = downloadPdf(form, { fileName: 'form.pdf', css, copyFormValues: true });
        internal.value = 'Private edit';
        if (mode === 'form-stale') ready.checked = false;
        return (await job).pages;
      } finally { form.remove(); }
    }
    if (mode === 'bytes') {
      const result = await renderElement(order, { css });
      return [result.pages, result.previews.length, result.pdf.slice(0, 5).join()];
    }
    if (mode === 'invalid') await downloadPdf(order, { fileName: '../sample.pdf' });
    if (mode === 'cancel') {
      const ac = new AbortController();
      const job = downloadPdf(order, { ...options, signal: ac.signal });
      ac.abort();
      await job;
    }
    if (mode === 'stale') {
      const job = downloadPdf(order, options);
      order.querySelector('span').textContent = '2110';
      await job;
    }
    if (mode === 'html') {
      const result = await renderPdf({ html: '<p>A different order</p>', css });
      return [result.pages, result.pdf.length];
    }
    return 'unexpectedly rendered';
  } catch (e) {
    return e instanceof FullbleedError ? e.code : 'unexpected error';
  }
} };
document.querySelector('#save').addEventListener('click', async () => {
  status.textContent = 'printing';
  try {
    const result = await downloadPdf(order, options);
    status.textContent = String(result.pages);
    const blob = new Blob([result.previews[0]], { type: 'image/png' });
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    document.body.append(img);
  } catch (e) {
    status.textContent = e.code;
    console.warn(e.message);
  }
});

// SPDX-License-Identifier: MIT
const pass = document.querySelector('#pass');
const field = document.querySelector('#reference');
const form = document.querySelector('form');
const statusLine = document.querySelector('#status');
const options = {
  filename: 'workshop.pdf',
  margin: [12, 12],
  jsPDF: { unit: 'mm', format: 'a5', orientation: 'landscape' },
};
field.addEventListener('input', () => {
  for (const code of pass.querySelectorAll('.code strong')) code.textContent = field.value;
  statusLine.textContent = '';
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (field.disabled) return;
  const submit = form.querySelector('button');
  field.disabled = submit.disabled = true;
  statusLine.textContent = 'Preparing your pass…';
  try {
    const { pages } = await SearchablePdf.save(pass, options, {
      css: '.next { break-before: page }',
    });
    statusLine.textContent = `Downloaded ${pages} pages. Search the PDF for ${field.value}.`;
  } catch (error) {
    statusLine.textContent = error.message;
  } finally {
    field.disabled = submit.disabled = false;
  }
});

// SPDX-License-Identifier: MIT
const get = id => document.getElementById(id);
if (location.protocol === 'file:') document.body.classList.add('offline');

function update() {
  const n = Number(get('units').value);
  get('count').textContent = String(n);
  get('line').textContent = '$' + (n * 18).toFixed(2);
  get('total').textContent = '$' + (n * 18 + 14).toFixed(2);
}
get('units').addEventListener('change', update);
update();
get('make').disabled = !window.Fullbleed;
get('hint').textContent = window.Fullbleed
  ? 'Open the PDF and select the text. The receipt stays on this device.'
  : 'Could not load fullbleed.js. Save the script beside this file and reload.';

get('copy').onclick = async () => {
  const text = get('snippet');
  try {
    await navigator.clipboard.writeText(text.textContent);
    get('copy-status').textContent = 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(text);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    get('copy-status').textContent = 'Text selected. Use Copy to save the snippet.';
  }
};

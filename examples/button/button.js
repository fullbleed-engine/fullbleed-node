// SPDX-License-Identifier: MIT
import { checkBrowser, workerRenderer, engineVersion, FullbleedError } from '../../src/browser-session.js';

const workerSource = __BUTTON_WORKER__;
// Capture the classic script URL while it is executing. The npm build reads
// fixed paths relative to its own package, even on a page with a <base>.
// The downloadable single-file build embeds its assets in the worker.
const packageRoot = __BUTTON_HOSTED__ && /^https?:/.test(document.currentScript?.src)
  ? new URL('../', document.currentScript.src).href : undefined;
const invalid = message => { throw new FullbleedError('INVALID_INPUT', message); };

async function renderPdf(options) {
  checkBrowser();
  if (__BUTTON_HOSTED__ && !packageRoot) invalid('Use a classic script tag over HTTPS or localhost, or use the offline button.');
  const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  try {
    // A classic worker also runs in local file previews with an opaque origin.
    return await workerRenderer(url, 'classic', packageRoot).renderPdf(options);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Serialize the selected markup, not the live page or its computed styles.
// Import directly into the inert template document so copying an image or a
// custom element cannot cause a request or execute a component constructor.
const omit = '[hidden],[data-fullbleed-skip],[data-fullbleed-status],script,style,link,base,meta,iframe,embed,object,' +
  'noscript,template,button,input,textarea,select,canvas,audio,video,source,track';
function markup(element, assets) {
  if (!(element instanceof HTMLElement) || element === document.documentElement ||
      element === document.body) invalid('Choose one HTML element or template to print.');
  const template = document.createElement('template');
  const fragment = template.content;
  const isTemplate = element instanceof HTMLTemplateElement;
  if (!isTemplate && element.matches(omit)) invalid('Choose a printable element.');
  const node = fragment.ownerDocument.importNode(isTemplate ? element.content : element, true);
  fragment.append(node);
  for (const el of fragment.querySelectorAll(omit)) el.remove();
  for (const img of fragment.querySelectorAll('img')) {
    const src = img.getAttribute('src') || '';
    if (src.startsWith('assets/') && assets && Object.hasOwn(assets, src.slice(7))) continue;
    if (!/^data:image\/(?:png|jpeg|svg\+xml)[;,]/i.test(src)) {
      invalid('Use an inline picture or mark it data-fullbleed-skip. Web images are not fetched.');
    }
  }
  return template.innerHTML;
}

async function renderElement(element, options = {}) {
  return renderPdf({ ...options, html: markup(element, options?.assets) });
}

function filename(name) {
  if (typeof name !== 'string' || name.length > 160 || /[\\/:*?"<>|\x00-\x1f]/.test(name) ||
      !/^[^.\s].*\.pdf$/i.test(name)) invalid('Use a simple PDF filename, such as receipt.pdf.');
  return name;
}

function download(result, name = 'document.pdf') {
  filename(name);
  if (!(result?.pdf instanceof Uint8Array)) invalid('Pass the result of renderPdf or renderElement.');
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
}

function uniqueId(id) {
  if (!id) return null;
  const element = document.getElementById(id);
  if (element && document.querySelectorAll('#' + CSS.escape(id)).length !== 1) {
    invalid('Use a unique ID for the printable element and stylesheet.');
  }
  return element;
}

function snapshot(button) {
  const id = button.dataset.fullbleed;
  const element = uniqueId(id);
  if (!element) invalid('Set data-fullbleed to the ID of a printable element.');
  let css = '';
  if (button.hasAttribute('data-fullbleed-style')) {
    const style = uniqueId(button.dataset.fullbleedStyle);
    if (!(style instanceof HTMLStyleElement)) invalid('Set data-fullbleed-style to the ID of a style element.');
    css = style.textContent;
  }
  return { html: markup(element), css, name: filename(button.dataset.fullbleedFile ?? 'document.pdf') };
}

const states = new WeakMap();
async function print(button) {
  let status = states.get(button);
  if (!status?.isConnected) {
    status = document.createElement('span');
    status.setAttribute('data-fullbleed-status', '');
    status.setAttribute('role', 'status');
    button.after(status);
    states.set(button, status);
  }
  const busy = button.getAttribute('aria-busy');
  const disabled = button.getAttribute('aria-disabled');
  button.setAttribute('aria-busy', 'true');
  button.setAttribute('aria-disabled', 'true');
  status.textContent = 'Preparing PDF…';
  try {
    const { html, css, name } = snapshot(button);
    const result = await renderPdf({ html, css, maxPages: 40 });
    if (!button.isConnected) return;
    const now = snapshot(button);
    if (now.html !== html || now.css !== css || now.name !== name) {
      status.textContent = 'The document changed. Try again to download the latest version.';
      return;
    }
    download(result, name);
    status.textContent = `Download started · ${result.pages} ${result.pages === 1 ? 'page' : 'pages'}`;
  } catch (error) {
    status.textContent = error instanceof FullbleedError ? error.message : 'Could not generate the PDF. Check the page settings and try again.';
  } finally {
    for (const [key, value] of [['aria-busy', busy], ['aria-disabled', disabled]]) {
      if (value === null) button.removeAttribute(key);
      else button.setAttribute(key, value);
    }
  }
}

if (!('Fullbleed' in window)) {
  window.Fullbleed = Object.freeze({ version: __BUTTON_VERSION__, engineVersion, renderPdf, renderElement, download, FullbleedError });
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button[data-fullbleed]');
    if (!button || event.defaultPrevented) return;
    event.preventDefault();
    if (!button.matches(':disabled,[aria-disabled="true"],[aria-busy="true"]')) void print(button);
  });
}

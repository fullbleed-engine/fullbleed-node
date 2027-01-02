// SPDX-License-Identifier: MIT
import { checkBrowser, workerRenderer, FullbleedError } from './browser-session.js';
import { elementTools } from './element.js';

export { FullbleedError, version, engineVersion } from './browser-session.js';

const invalid = message => { throw new FullbleedError('INVALID_INPUT', message); };
const { prepareElement, filename, download } = elementTools(invalid);
const workerSource = __BUTTON_WORKER__;

// The build generates a literal reference to each pinned asset. The bundler
// sees the files at build time. The worker reads and verifies them on demand.
export function getNoticesUrl() {
  return __DOWNLOAD_FILES__().notices;
}

export async function renderPdf(options) {
  checkBrowser();
  const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  try {
    return await workerRenderer(url, 'classic', __DOWNLOAD_FILES__()).renderPdf(options);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function capture(element, options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) invalid('Pass an options object.');
  if (Object.hasOwn(options, 'html')) invalid('Use renderPdf({ html }) to print an HTML string.');
  const { copyStyles, copyCanvas, copyFormValues, ...rest } = options;
  return { ...rest, ...prepareElement(element, { copyStyles, copyCanvas, copyFormValues, css: rest.css, assets: rest.assets }) };
}

export async function renderElement(element, options = {}) {
  checkBrowser();
  return renderPdf(capture(element, options));
}

export async function downloadPdf(element, options = {}) {
  checkBrowser();
  const { fileName = 'document.pdf', ...job } = capture(element, options);
  filename(fileName);
  const connected = element.isConnected;
  const result = await renderPdf(job);
  if (job.signal?.aborted) throw new FullbleedError('ABORTED', 'PDF rendering was aborted.');
  const latest = capture(element, options);
  if ((connected && !element.isConnected) || job.html !== latest.html || job.css !== latest.css ||
      fileName !== (latest.fileName ?? 'document.pdf')) {
    throw new FullbleedError('DOCUMENT_CHANGED', 'The content changed while printing. Try the download again.');
  }
  download(result, fileName);
  return result;
}

// SPDX-License-Identifier: MIT
import { checkBrowser, workerRenderer, version, engineVersion, FullbleedError } from './browser-session.js';
import { elementTools } from './element.js';

export { version, engineVersion, FullbleedError };
const invalid = message => { throw new FullbleedError('INVALID_INPUT', message); };
export const { prepareElement } = elementTools(invalid);

/** Create a browser renderer using the assets copied to your site's static directory. */
export function createRenderer(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) invalid('Pass an assetBaseUrl pointing to your hosted Fullbleed assets.');
  for (const key of Object.keys(options)) if (key !== 'assetBaseUrl') invalid(`Unknown renderer option: ${key}`);
  checkBrowser();
  if (typeof options.assetBaseUrl !== 'string' && !(options.assetBaseUrl instanceof URL)) invalid('assetBaseUrl must be a URL or URL string.');
  let base;
  try { base = new URL(options.assetBaseUrl, globalThis.location.href); }
  catch { invalid('assetBaseUrl is not a valid URL.'); }
  if (!['http:', 'https:'].includes(base.protocol) || base.origin !== globalThis.location.origin || base.username || base.password || base.search || base.hash || !base.pathname.endsWith('/')) {
    invalid('assetBaseUrl must be a same-origin HTTP(S) directory URL ending in /, without credentials, a query or a fragment.');
  }
  const entry = new URL('worker.js', base);
  entry.searchParams.set('v', version);
  return workerRenderer(entry.href);
}

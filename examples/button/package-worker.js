// SPDX-License-Identifier: MIT
import { serve } from '../../src/browser-runtime.js';

// Only the five manifest entries selected by the runtime are requested.
// serve() checks each length and digest before compiling or using the bytes.
serve(async (name, packageRoot) => {
  const path = name === 'engine.wasm' ? 'dist/engine.wasm' : 'assets/' + name;
  // The classic button uses a package directory. Module builds supply the
  // final URLs, including the bundler's content hashes and public base path.
  const url = typeof packageRoot === 'string' ? new URL(path, packageRoot) : new URL(packageRoot[name]);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Serve the npm package over HTTPS or localhost, or use the offline button.');
  }
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
});

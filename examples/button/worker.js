// SPDX-License-Identifier: MIT
import { serve } from '../../src/browser-runtime.js';

// The build embeds only the verified Wasm module and the four bundled fonts.
// Decode inside the disposable worker. No importScripts, fetch or page assets.
const files = __BUTTON_FILES__;
serve(name => {
  const encoded = files[name];
  if (!encoded) throw new Error('Missing built-in file: ' + name);
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
});

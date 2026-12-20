// SPDX-License-Identifier: MIT
// Compilation precedes the renderer's timeout and can be expensive. Keep it
// off the UI thread and let the editor terminate it on edit or timeout.
import { prepareTailwind } from './runtime/tailwind.js';

self.onmessage = async ({ data: html }) => {
  try {
    self.postMessage({ document: await prepareTailwind({ html }) });
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not compile these classes.' });
  }
};

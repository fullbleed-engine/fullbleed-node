// SPDX-License-Identifier: MIT
import { readDocx } from './docx.mjs';

self.onmessage = async ({ data }) => {
  try {
    const document = await readDocx(new Uint8Array(data));
    self.postMessage({ document });
  } catch (error) {
    self.postMessage({ error: error.message.slice(0, 200) });
  }
};

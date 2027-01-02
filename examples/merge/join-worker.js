// SPDX-License-Identifier: MIT
import { countPages, mergePdfs } from './merge.mjs';

// The parent can terminate a slow PDF parse without blocking the editor.
function renderPdf(job) {
  return new Promise(resolve => {
    self.onmessage = event => resolve(event.data);
    self.postMessage({ cover: job });
  });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.check) {
      const pages = [];
      for (const bytes of data.check) pages.push(await countPages(bytes));
      self.postMessage({ result: pages });
    } else {
      const result = await mergePdfs(data.parts, { title: data.title, style: data.style, renderPdf });
      self.postMessage({ result }, [result.pdf.buffer]);
    }
  } catch (error) {
    self.postMessage({ problem: error.message });
  }
};

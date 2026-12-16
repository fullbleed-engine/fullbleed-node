// SPDX-License-Identifier: MIT
import MarkdownIt from './parser.js';
import { documentHtml } from './document.mjs';

self.onmessage = ({ data }) => {
  try {
    self.postMessage(documentHtml(MarkdownIt, data.source, data.pictures));
  } catch {
    self.postMessage({ error: 'Could not parse this Markdown. Check the file or try a smaller section.' });
  }
};

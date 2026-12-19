// SPDX-License-Identifier: MIT
import MarkdownIt from './parser.js';
import { outline } from './outline.mjs';
import { documentHtml } from './document.mjs';

self.onmessage = ({ data }) => {
  try {
    if (data.outline) {
      const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
      self.postMessage(outline(md.parse(data.source, {})));
    } else {
      self.postMessage(documentHtml(MarkdownIt, data.source, data.pictures));
    }
  } catch {
    self.postMessage({ error: 'Could not parse this Markdown. Check the file or try a smaller section.' });
  }
};

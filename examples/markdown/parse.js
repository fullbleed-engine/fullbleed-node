// SPDX-License-Identifier: MIT
import MarkdownIt from './parser.js';
import { outline } from './outline.mjs';
import { documentHtml } from './document.mjs';

self.onmessage = async ({ data }) => {
  try {
    if (data.outline) {
      const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
      self.postMessage(outline(md.parse(data.source, {})));
    } else {
      const plugin = data.diagrams ? (await import('./diagrams.js')).mermaidFences : undefined;
      const math = data.math ? (await import('./math.mjs')).equations : undefined;
      self.postMessage(documentHtml(MarkdownIt, data.source, data.pictures, plugin, math));
    }
  } catch (error) {
    const message = data.diagrams || data.math
      ? 'Could not load the converter. Check your connection or turn off optional formats.'
      : 'Could not parse this Markdown. Check the file or try a smaller section.';
    self.postMessage({ error: /^(Mermaid at line |Equation \d+\.)/.test(error.message) ? error.message : message });
  }
};

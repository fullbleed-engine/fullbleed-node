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
      self.postMessage(documentHtml(MarkdownIt, data.source, data.pictures, plugin));
    }
  } catch (error) {
    const message = data.diagrams ? 'Could not prepare the diagrams. Check the connection or turn off Mermaid.'
      : 'Could not parse this Markdown. Check the file or try a smaller section.';
    self.postMessage({ error: error.message?.startsWith('Mermaid at line ') ? error.message : message });
  }
};

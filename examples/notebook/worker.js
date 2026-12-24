// SPDX-License-Identifier: MIT
import MarkdownIt from '../parser.js';
import { compose, readNotebook } from './notebook.mjs';

self.onmessage = ({ data: { bytes, settings } }) => {
  try {
    const output = compose(MarkdownIt, readNotebook(bytes), settings);
    self.postMessage({ output }, Object.values(output.job.assets).map(x => x.buffer));
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

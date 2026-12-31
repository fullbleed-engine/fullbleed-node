// SPDX-License-Identifier: MIT
'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const here = join(__dirname, '..');
const file = name => readFileSync(join(here, 'examples', name), 'utf8');
const example = {
  invoice: { format: 'invoice', invoice: JSON.parse(file('invoice.json')), fileName: 'HP-1042.pdf' },
  markdown: { format: 'markdown', markdown: file('report.md'), paper: 'Letter', fileName: 'survey.pdf' },
  html: { format: 'html', html: file('pass.html'), css: file('pass.css'), fileName: 'pass-017.pdf' },
};

async function run(Node, parameters, options = {}) {
  const items = parameters.map((_, i) => ({ json: { id: i }, binary: { source: { id: 'original' + i } } }));
  const [output] = await new Node().execute.call({
    getInputData: () => items,
    getNodeParameter: (name, i, fallback) => Object.hasOwn(parameters[i], name) ? parameters[i][name] : fallback,
    continueOnFail: () => !!options.continue,
    getExecutionCancelSignal: () => options.signal,
    helpers: {
      async prepareBinaryData(data, fileName, mimeType) {
        if (options.failStorage) throw new Error('Synthetic storage error with PRIVATE detail');
        return { data: data.toString('base64'), fileName, mimeType };
      },
    },
  });
  return output;
}
module.exports = { example, run };

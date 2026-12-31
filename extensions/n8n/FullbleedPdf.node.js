// SPDX-License-Identifier: MIT
'use strict';
const { createRenderQueue } = require('fullbleed');
const { prepareMarkdown } = require('fullbleed/markdown');
const { invoice, invoiceCss, InputError } = require('./invoice.cjs');

// Bound active render processes across concurrent executions in this n8n process.
const queue = createRenderQueue({ concurrency: 1, maxQueue: 4, isolation: 'process' });

const messages = {
  QUEUE_FULL: 'The PDF queue is busy. Retry later or reduce workflow concurrency.',
  TIMEOUT: 'The PDF took too long. Split the document and retry.',
  PAGE_LIMIT: 'The PDF exceeds 50 pages. Split the document.',
  MISSING_GLYPHS: 'The bundled fonts lack a character used by this document.',
  INVALID_INPUT: 'Review the document, CSS and character limits.',
};

function safeName(value) {
  if (typeof value !== 'string' || value !== value.trim() || !value || /[\\/:*?"<>|\x00-\x1f\x7f]/.test(value)
      || /^[.]|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value) ||
      Buffer.byteLength(value) > 120) throw new InputError('Use a short file name without a folder or special characters.');
  return /\.pdf$/i.test(value) ? value : value + '.pdf';
}

function prepare(get) {
  const format = get('format');
  const paper = get('paper', 'A4');
  const css = get('css', '');
  if (!['A4', 'Letter'].includes(paper)) throw new InputError('Choose A4 or Letter paper.');
  if (typeof css !== 'string' || Buffer.byteLength(css) > 65536) throw new InputError('Use at most 64 KiB of print CSS.');
  const rules = `@page { size: ${paper}; margin: 18mm }`;
  if (format === 'invoice') {
    return { html: invoice(get('invoice')), css: [rules, invoiceCss, css].join('\n') };
  }
  if (format !== 'html' && format !== 'markdown') throw new InputError('Choose HTML, Markdown or Invoice.');
  const source = get(format);
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source) > 262144) {
    throw new InputError('Provide nonempty document text up to 256 KiB.');
  }
  if (format === 'html') return { html: source, css: rules + '\n' + css };
  try {
    const { document, skippedImages } = prepareMarkdown(source, { paper, css });
    if (skippedImages) throw new InputError('Markdown images need separate files. Remove the image references to continue.');
    return document;
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('Check the Markdown source and print settings.');
  }
}

class FullbleedPdf {
  description = {
    displayName: 'Fullbleed PDF',
    name: 'fullbleedPdf',
    icon: 'file:icons/fullbleed.svg',
    group: ['transform'],
    version: 1,
    description: 'Create a local PDF attachment from HTML, Markdown or invoice JSON',
    defaults: { name: 'Fullbleed PDF' },
    inputs: ['main'],
    outputs: ['main'],
    properties: [
      {
        displayName: 'Document', name: 'format', type: 'options', default: 'html', noDataExpression: true,
        options: [
          { name: 'HTML', value: 'html' },
          { name: 'Invoice (USD)', value: 'invoice' },
          { name: 'Markdown', value: 'markdown' },
        ],
      },
      {
        displayName: 'HTML', name: 'html', type: 'string', typeOptions: { rows: 6 },
        default: '={{ $json.html }}', displayOptions: { show: { format: ['html'] } }, required: true,
        description: 'Trusted static HTML. No browser scripts or web requests.',
      },
      {
        displayName: 'Markdown', name: 'markdown', type: 'string', typeOptions: { rows: 6 },
        default: '={{ $json.output }}', displayOptions: { show: { format: ['markdown'] } }, required: true,
        description: 'Report text with Markdown formatting. Omit images.',
      },
      {
        displayName: 'Invoice JSON', name: 'invoice', type: 'json', default: '={{ $json }}',
        displayOptions: { show: { format: ['invoice'] } }, required: true,
        description: 'An invoice object with seller, customer, number, date and items. Use decimal strings for unitPrice. USD only, without tax.',
      },
      {
        displayName: 'Paper Size', name: 'paper', type: 'options', default: 'A4',
        options: [{ name: 'A4', value: 'A4' }, { name: 'US Letter', value: 'Letter' }],
      },
      {
        displayName: 'Print CSS', name: 'css', type: 'string', typeOptions: { rows: 4 }, default: '',
        description: 'Optional CSS applied last. A custom @page rule can override the paper size.',
      },
      {
        displayName: 'File Name', name: 'fileName', type: 'string', default: 'report.pdf', required: true,
        description: 'File name without a path. A .pdf extension is added when missing.',
      },
      {
        displayName: 'Output Binary Field', name: 'field', type: 'string', default: 'data', required: true,
        description: 'An unused field for the attachment. Existing files stay in their original fields.',
      },
    ],
  };

  async execute() {
    const items = this.getInputData();
    const output = [];
    const signal = this.getExecutionCancelSignal?.();
    for (const [i, item] of items.entries()) {
      signal?.throwIfAborted();
      const get = (name, fallback) => this.getNodeParameter(name, i, fallback);
      try {
        const field = get('field', 'data');
        if (typeof field !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(field) ||
            field in (item.binary || {}) || ['constructor', 'prototype'].includes(field)) {
          throw new InputError('Use an unused binary field starting with a letter. Only letters, digits and underscores are allowed.');
        }
        const fileName = safeName(get('fileName', 'report.pdf'));
        const options = prepare(get);
        const { pdf } = await queue.renderPdf({ ...options, signal, maxPages: 50, timeoutMs: 30000 });
        signal?.throwIfAborted();
        const file = await this.helpers.prepareBinaryData(pdf, fileName, 'application/pdf');
        output.push({ json: item.json, binary: { ...item.binary, [field]: file }, pairedItem: { item: i } });
      } catch (error) {
        signal?.throwIfAborted();
        // Do not include document text or expressions in the node's error message.
        const known = Object.hasOwn(messages, error?.code);
        const message = error instanceof InputError ? error.message : known ? messages[error.code]
          : 'Could not create the PDF. Check the input and the local renderer installation.';
        const detail = `Fullbleed PDF, item ${i + 1}. ${message}`;
        if (!this.continueOnFail()) throw new Error(detail);
        output.push({ json: { error: detail }, pairedItem: { item: i } });
      }
    }
    return [output];
  }
}

module.exports = { FullbleedPdf };

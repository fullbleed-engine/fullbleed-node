// SPDX-License-Identifier: MIT
'use strict';
const { isValidElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { FullbleedError, renderPdf } = require('./index.cjs');

// Run user components on the caller's thread. Only HTML and ordinary
// Fullbleed options cross the worker or child-process boundary.
function prepareReact(element, options = {}) {
  const invalid = message => { throw new FullbleedError('INVALID_INPUT', message); };
  if (!isValidElement(element)) invalid('Pass a React element such as <Invoice />.');
  if (!options || typeof options !== 'object' || Array.isArray(options) || 'html' in options) {
    invalid('Pass render options without html. The React element supplies the markup.');
  }
  if (options.signal?.aborted) throw new FullbleedError('ABORTED', 'PDF rendering was aborted.');
  const html = renderToStaticMarkup(element);
  if (!html.trim()) invalid('The React element returned no printable markup.');
  return { ...options, html };
}

async function renderReactPdf(element, options) {
  return renderPdf(prepareReact(element, options));
}

exports.prepareReact = prepareReact;
exports.renderReactPdf = renderReactPdf;

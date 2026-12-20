// SPDX-License-Identifier: MIT
import react = require('react');
import pdf = require('fullbleed/react/server');
import fullbleed = require('fullbleed');
const element = react.createElement('p', { className: 'title' }, 'Annual report');
const input: fullbleed.RenderOptions = pdf.prepareReact(element);
const printable: Promise<fullbleed.RenderResult> = pdf.renderReactPdf(element, { maxPages: 2 });

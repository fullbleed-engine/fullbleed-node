// SPDX-License-Identifier: MIT
import { tex } from '@mdit/plugin-tex';
import { mathjax } from '@mathjax/src/mjs/mathjax.js';
import { liteAdaptor } from '@mathjax/src/mjs/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/mjs/handlers/html.js';
import { TeX } from '@mathjax/src/mjs/input/tex.js';
import '@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js';
import { SVG } from '@mathjax/src/mjs/output/svg.js';
import { MathJaxTexFont } from '@mathjax/mathjax-tex-font/mjs/svg.js';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

// Only copy print geometry. TeX, links, computed styles, identifiers and
// unknown font fallbacks must never be spliced into the Markdown HTML.
const numeric = /^-?(?:\d+\.?\d*|\.\d+)$/;
const geometry = {
  g: [],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'x2', 'y1', 'y2'],
  path: [],
};
function invalid() { throw new Error('Unsupported equation geometry.'); }

function shape(node, budget, depth = 0) {
  const tag = adaptor.kind(node);
  if (depth > 64 || --budget.nodes < 0 || !Object.hasOwn(geometry, tag)) invalid();
  const get = name => adaptor.getAttribute(node, name);
  let attrs = '';
  for (const key of [...geometry[tag], 'stroke-width']) {
    const value = get(key);
    if (value !== undefined) {
      if (!numeric.test(value)) invalid();
      attrs += ` ${key}="${value}"`;
    }
  }
  const transform = get('transform');
  if (transform) {
    if (!/^(?:(?:translate|scale|rotate)\([-+.,\d ]+\) *)+$/.test(transform)) invalid();
    attrs += ` transform="${transform}"`;
  }
  if (get('fill') === 'none') attrs += ' fill="none"';
  if (tag === 'path') {
    const d = get('d');
    if (!d || !/^[MmLlHhVvCcSsQqTtAaZz0-9eE+., \-]+$/.test(d)) invalid();
    attrs += ` d="${d}"`;
    budget.paths++;
  }
  const children = adaptor.childNodes(node).map(n => shape(n, budget, depth + 1));
  return `<${tag}${attrs}>${children.join('')}</${tag}>`;
}

function equation(svg, display, budget) {
  if (!svg || adaptor.kind(svg) !== 'svg') invalid();
  const view = adaptor.getAttribute(svg, 'viewBox').split(/\s+/).map(Number);
  const [, , w, h] = view;
  if (view.length !== 4 || !view.every(Number.isFinite) || !(w > 0 && h > 0)) invalid();
  const scale = display ? Math.min(0.021, 540 / w, 390 / h) : 0.015;
  if (scale < 0.012 || (!display && (w * scale > 320 || h * scale > 45))) {
    throw new RangeError(display ? 'Split long equations into smaller blocks.' : 'Use a display block for a large expression.');
  }
  const width = Math.ceil(w * scale), height = Math.ceil(h * scale);
  budget.paths = 0;
  const body = adaptor.childNodes(svg).map(n => shape(n, budget)).join('');
  if (!budget.paths || (budget.bytes -= body.length) < 0) invalid();
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view.join(' ')}" fill="#192e3a" stroke="#192e3a" stroke-width="0">${body}</svg>`;
  return display
    ? `<div class="equation" style="width:${width}px;margin:12pt auto 15pt;break-inside:avoid">${image}</div>\n`
    : image;
}

export function equations(md) {
  const budget = { nodes: 8000, bytes: 2 * 1024 * 1024 };
  let count = 0;
  // Use only the bundled TeX and AMS commands. No loader, extensions,
  // external fonts, DOM attachment, or document-wide glyph references.
  const input = new TeX({ packages: ['base', 'ams'], formatError(_jax, err) { throw err; } });
  // The PDF wraps each equation as a unit. MathJax would otherwise split
  // inline expressions at operators into multiple SVG siblings.
  const output = new SVG({
    fontCache: 'none', fontData: MathJaxTexFont, linebreaks: { inline: false },
  });
  const doc = mathjax.document('', { InputJax: input, OutputJax: output });
  md.use(tex, {
    mathFence: true,
    render(source, display) {
      const fail = message => { throw new Error(`Equation ${count}. ${message}`); };
      if (++count > 80) fail('Use up to 80 equations per document.');
      if (source.length > 1024) fail('Keep each expression within 1,024 characters.');
      try {
        const result = doc.convert(source, { display });
        const parts = adaptor.childNodes(result);
        if (parts.length !== 1) invalid();
        return equation(parts[0], display, budget);
      } catch (error) {
        fail(error instanceof RangeError && /^(Split long|Use a display)/.test(error.message)
          ? error.message : 'Check the TeX syntax or simplify the expression.');
      }
    },
  });
}

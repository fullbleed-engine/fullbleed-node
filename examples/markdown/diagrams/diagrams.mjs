// SPDX-License-Identifier: MIT
import { renderMermaidSVG } from 'beautiful-mermaid';
import { SaxesParser } from 'saxes';

// The upstream SVG uses a style block with a web font, CSS variables and
// color-mix(). Emit only the static geometry needed by the print renderer.
const colors = {
  bg: '#ffffff', fg: '#183837', _text: '#183837', '_text-sec': '#365d57',
  '_text-muted': '#416761', '_text-faint': '#78958d', _line: '#226c62',
  _arrow: '#126055', '_node-fill': '#e2f1eb', '_node-stroke': '#177065',
  '_group-fill': '#ffffff', '_group-hdr': '#ecf5f0', '_inner-stroke': '#8bb9ae',
  '_key-badge': '#d2e9e1',
};
const tags = new Set('g defs marker rect polygon polyline path line circle ellipse text tspan'.split(' '));
const attributes = new Set(('x y x1 x2 y1 y2 cx cy r rx ry dx dy width height d points transform ' +
  'id markerWidth markerHeight markerUnits orient refX refY marker-start marker-end viewBox ' +
  'fill stroke stroke-width stroke-dasharray stroke-linecap stroke-linejoin fill-rule ' +
  'font-size font-weight font-style text-anchor dominant-baseline opacity fill-opacity stroke-opacity').split(' '));
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const invalid = () => { throw new Error('Unsupported diagram geometry.'); };

function attribute(key, value, prefix) {
  if (key === 'fill' || key === 'stroke') {
    const variable = /^var\(--([\w-]+)\)$/.exec(value);
    if (variable && Object.hasOwn(colors, variable[1])) return colors[variable[1]];
    if (/^(?:none|#[\da-f]{3,8})$/i.test(value)) return value;
  } else if (key === 'id') {
    if (/^[\w-]+$/.test(value)) return prefix + value;
  } else if (key === 'marker-start' || key === 'marker-end') {
    if (/^url\(#[\w-]+\)$/.test(value)) return value.replace('#', '#' + prefix);
  } else if (/^[\w .,+()-]+$/.test(value) && !/url/i.test(value)) {
    return value;
  }
  invalid();
}

export function printSvg(svg, index) {
  if (svg.length > 256 * 1024) invalid();
  const parser = new SaxesParser();
  const parts = [];
  const prefix = 'diagram-' + index + '-';
  let width, style = false, labels = 0;
  parser.on('doctype', invalid);
  parser.on('processinginstruction', invalid);
  parser.on('opentag', ({ name, attributes: attrs }) => {
    if (style) invalid();
    if (name === 'style') { style = true; return; }
    if (name === 'svg') {
      if (width || !/^0 0 [\d.]+ [\d.]+$/.test(attrs.viewBox)) invalid();
      const [, , w, h] = attrs.viewBox.split(' ').map(Number);
      if (!(w > 0 && h > 0)) invalid();
      const scale = Math.min(1.4, 610 / w, 540 / h);
      if (scale < 0.55) throw new Error('Split the diagram into smaller steps to keep labels readable.');
      width = Math.ceil(w * scale);
      const height = Math.ceil(h * scale);
      parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${attrs.viewBox}" width="${width}" height="${height}" font-family="Inter">`);
      return;
    }
    if (!width || !tags.has(name)) invalid();
    parts.push('<' + name);
    for (const [key, value] of Object.entries(attrs)) {
      if (attributes.has(key)) parts.push(' ' + key + '="' + attribute(key, value, prefix) + '"');
    }
    parts.push('>');
  });
  parser.on('closetag', ({ name }) => {
    if (name === 'style') style = false;
    else parts.push('</' + name + '>');
  });
  parser.on('text', value => {
    if (style || !value.trim()) return;
    labels++;
    parts.push(escape(value));
  });
  parser.write(svg).close();
  if (!labels) invalid();
  return `<div class="mermaid" style="width:${width}px;margin:10pt auto 14pt;break-inside:avoid">${parts.join('')}</div>\n`;
}

// Use the parser's fence tokens, including tildes and nested Markdown.
// The input stays as text until the user explicitly enables diagrams.
export function mermaidFences(md) {
  const original = md.renderer.rules.fence;
  let count = 0;
  md.renderer.rules.fence = (tokens, i, ...rest) => {
    const { info, content, map } = tokens[i];
    if (!/^mermaid$/i.test(info.trim())) return original(tokens, i, ...rest);
    const fail = reason => { throw new Error(`Mermaid at line ${map[0] + 1}: ${reason} Turn off diagrams to print the source.`); };
    if (++count > 6) fail('Use at most six diagrams.');
    if (content.length > 8192 || content.split('\n').length > 81) fail('Use up to 80 lines and 8,192 characters per diagram.');
    const lines = content.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('%%'));
    if (!/^(?:(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)\b|stateDiagram(?:-v2)?\b|sequenceDiagram\b|classDiagram\b|erDiagram\b)/.test(lines[0] ?? '')) {
      fail('Choose a flowchart, sequence, state, class or ER diagram.');
    }
    if (/%%\s*\{|(?:^|[;\n])\s*(?:style|classDef|linkStyle|click)\b/i.test(content)) {
      fail('Remove custom styles, configuration and click actions.');
    }
    try {
      const svg = renderMermaidSVG(content, { font: 'Inter', padding: 16, interactive: false });
      return printSvg(svg, count);
    } catch (error) {
      fail(error.message?.startsWith('Split the diagram') ? error.message : 'Check the diagram syntax and labels.');
    }
  };
}

// SPDX-License-Identifier: MIT
// Read only properties whose computed values are paint, lengths or keywords.
// Page geometry, font resolution and line wrapping belong to the print engine.
// Leave tracking to print CSS. Tight screen tracking can fragment searchable
// amounts into single characters. Avoid URLs and custom properties entirely.
const typography = [
  'color', 'font-size', 'font-weight', 'font-style', 'line-height',
  'text-align', 'text-transform', 'text-decoration-line',
];
const edges = ['top', 'right', 'bottom', 'left'];
const flex = ['flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'row-gap', 'column-gap'];

function declarations(style) {
  let css = '';
  function add(key) {
    const value = style.getPropertyValue(key);
    if (value) css += `${key}:${value};`;
  }
  typography.forEach(add);
  if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') add('background-color');
  // Horizontal auto margins can resolve to a large viewport-dependent offset.
  add('margin-top');
  add('margin-bottom');
  add('padding');
  for (const edge of edges) {
    const border = `border-${edge}`;
    if (style.getPropertyValue(border + '-width') !== '0px') {
      add(border + '-width');
      add(border + '-style');
      add(border + '-color');
    }
  }
  if (style.borderRadius !== '0px') add('border-radius');
  if (style.display === 'table') add('border-collapse');
  if (['block', 'inline', 'inline-block', 'flex', 'inline-flex'].includes(style.display)) add('display');
  if (style.display === 'flex' || style.display === 'inline-flex') flex.forEach(add);
  return css;
}

// Canvas backing pixels may be larger than the displayed chart on a high-DPI
// screen. Keep the PNG at full resolution but let print CSS override its width.
// Build a new inert image. Never carry over handlers, srcset or fallback nodes.
function replaceCanvas(source, target, style, invalid) {
  let png;
  try {
    png = source.toDataURL('image/png');
  } catch {
    invalid('Cannot read canvas pixels. Use an origin-clean canvas or mark it data-fullbleed-skip.');
  }
  if (!png.startsWith('data:image/png;base64,')) {
    invalid('Cannot encode the canvas as PNG. Reduce its size or mark it data-fullbleed-skip.');
  }
  const image = target.ownerDocument.createElement('img');
  for (const key of ['id', 'class', 'style']) {
    if (target.hasAttribute(key)) image.setAttribute(key, target.getAttribute(key));
  }
  image.style.removeProperty('width');
  image.style.removeProperty('height');
  image.width = Math.max(1, Math.round(parseFloat(style.width) || source.width));
  image.alt = source.getAttribute('aria-label') || '';
  image.src = png;
  target.replaceWith(image);
}

const fields = 'input,textarea,select';
const printableTypes = new Set([
  'text', 'search', 'email', 'tel', 'url', 'number', 'range', 'color',
  'date', 'time', 'datetime-local', 'month', 'week', 'checkbox', 'radio',
]);
const sensitive = /(?:^|\s)(?:cc-\S+|current-password|new-password|one-time-code)(?:\s|$)/i;

function hiddenStyle(style) {
  return style.display === 'none' || style.visibility === 'hidden' ||
    style.visibility === 'collapse' || style.contentVisibility === 'hidden';
}

function printableOption(option) {
  if (option.closest('[hidden],[data-fullbleed-skip],[data-fullbleed-status]')) return false;
  const group = option.parentElement;
  return !hiddenStyle(getComputedStyle(option)) &&
    (!(group instanceof HTMLOptGroupElement) || !hiddenStyle(getComputedStyle(group)));
}

// The caller must opt in AND mark each field. Never serialize a control's
// attributes, option IDs, default contents or markup into a replacement.
function replaceField(source, target) {
  const marker = source.getAttribute('data-fullbleed-value');
  if ((marker !== '' && marker !== 'true') || sensitive.test(source.getAttribute('autocomplete') || '')) {
    target.remove();
    return;
  }

  let text;
  if (source instanceof HTMLInputElement) {
    const type = (source.getAttribute('type') || 'text').toLowerCase();
    if (!printableTypes.has(type) || source.type !== type) {
      target.remove();
      return;
    }
    if (type === 'checkbox' && source.indeterminate) text = 'Mixed';
    else if (type === 'checkbox' || type === 'radio') text = source.checked ? 'Yes' : 'No';
    else text = source.value;
  } else if (source instanceof HTMLSelectElement) {
    text = Array.from(source.selectedOptions)
      .filter(printableOption)
      .map(option => option.label).join(', ');
  } else if (source instanceof HTMLTextAreaElement) {
    text = source.value;
  } else {
    target.remove();
    return;
  }

  const doc = target.ownerDocument;
  const span = doc.createElement('span');
  span.className = 'fullbleed-value';
  for (const line of text.split(/\r\n?|\n/)) {
    if (span.hasChildNodes()) span.append(doc.createElement('br'));
    span.append(doc.createTextNode(line));
  }
  target.replaceWith(span);
}

// Walk the live tree and its inert clone in lockstep. Do not read styles from
// an omitted subtree or perform layout-affecting writes to the source.
function snapshotTree(element, clone, omit, invalid, copyStyles) {
  if (!Reflect.get(Node.prototype, 'isConnected', element) || Reflect.get(Node.prototype, 'ownerDocument', element) !== document ||
      element instanceof HTMLTemplateElement) {
    invalid('Copying styles, canvases or form values requires a mounted HTML element in this document.');
  }
  // Classes keep visually distinct cells distinct even on engine versions
  // that cache table styles by tag and class. Preserve all author classes.
  // Bound the total raw pixel count before encoding. The existing 4 MB
  // HTML + CSS limit also applies to the resulting inline PNGs.
  let pixels = 0;
  const rules = new Map();
  const pending = [[element, clone]];
  while (pending.length) {
    const [source, target] = pending.pop();
    if (Element.prototype.matches.call(source, omit)) {
      Element.prototype.remove.call(target);
      continue;
    }
    const style = getComputedStyle(source);
    if (hiddenStyle(style)) {
      if (source === element) invalid('Choose a visible element to print.');
      Element.prototype.remove.call(target);
      continue;
    }
    if (Element.prototype.matches.call(source, fields)) {
      replaceField(source, target);
      continue;
    }
    if (copyStyles && source instanceof HTMLElement) {
      const css = declarations(style);
      if (!rules.has(css)) rules.set(css, `fullbleed-print-${rules.size}`);
      Reflect.get(Element.prototype, 'classList', target).add(rules.get(css));
    }
    if (source instanceof HTMLCanvasElement) {
      if (!source.width || !source.height) invalid('Give the canvas a nonzero width and height before printing.');
      pixels += source.width * source.height;
      if (pixels > 8_388_608) invalid('Reduce the total canvas size to 8,388,608 pixels or fewer.');
      replaceCanvas(source, target, style, invalid);
      continue;
    }
    // Named controls can shadow form.children, form.lastElementChild and
    // even form.matches. Read the DOM directly so no sibling escapes filtering.
    const children = Reflect.get(Element.prototype, 'children', source);
    const copies = Reflect.get(Element.prototype, 'children', target);
    if (children.length !== copies.length) invalid('The document changed while copying.');
    for (let i = children.length - 1; i >= 0; i--) pending.push([children[i], copies[i]]);
  }
  return Array.from(rules, ([css, name]) => `.${name}{${css}}\n`).join('');
}

// Share DOM and download behavior without importing a second copy of the
// renderer. Let each entry point supply its own FullbleedError constructor.
export function elementTools(invalid) {
  // Import directly into the inert template document so copying an image or a
  // custom element cannot cause a request or execute a component constructor.
  const excluded = '[hidden],[data-fullbleed-skip],[data-fullbleed-status],script,style,link,base,meta,iframe,embed,object,' +
    'noscript,template,button,datalist,audio,video,source,track';
  function prepareElement(element, { assets, css = '', copyStyles = false, copyCanvas = false, copyFormValues = false } = {}) {
    if (typeof copyCanvas !== 'boolean') invalid('copyCanvas must be a boolean.');
    if (typeof copyFormValues !== 'boolean') invalid('copyFormValues must be a boolean.');
    const omit = excluded + (copyCanvas ? '' : ',canvas') + (copyFormValues ? '' : ',' + fields);
    if (typeof copyStyles !== 'boolean') invalid('copyStyles must be a boolean.');
    if (typeof css !== 'string') invalid('css must be a string.');
    if (typeof HTMLElement === 'undefined' || !(element instanceof HTMLElement) || element === document.documentElement ||
        element === document.body) invalid('Choose one HTML element or template to print.');
    const template = document.createElement('template');
    const fragment = template.content;
    const isTemplate = element instanceof HTMLTemplateElement;
    if (!isTemplate && Element.prototype.matches.call(element, omit)) invalid('Choose a printable element.');
    const node = fragment.ownerDocument.importNode(isTemplate ? element.content : element, true);
    fragment.append(node);
    if (copyStyles || copyCanvas || copyFormValues) css = snapshotTree(element, node, omit, invalid, copyStyles) + css;
    else {
      for (const el of fragment.querySelectorAll(omit)) Element.prototype.remove.call(el);
    }
    for (const img of fragment.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (src.startsWith('assets/') && assets && Object.hasOwn(assets, src.slice(7))) continue;
      if (!/^data:image\/(?:png|jpeg|svg\+xml)[;,]/i.test(src)) {
        invalid('Use an inline picture or mark it data-fullbleed-skip. Web images are not fetched.');
      }
    }
    return { html: template.innerHTML, css, ...(assets === undefined ? {} : { assets }) };
  }

  function filename(name) {
    if (typeof name !== 'string' || name.length > 160 || /[\\/:*?"<>|\x00-\x1f]/.test(name) ||
        !/^[^.\s].*\.pdf$/i.test(name)) invalid('Use a simple PDF filename, such as receipt.pdf.');
    return name;
  }

  function download(result, name = 'document.pdf') {
    filename(name);
    if (!(result?.pdf instanceof Uint8Array)) invalid('Pass the result of renderPdf or renderElement.');
    const link = document.createElement('a');
    link.download = name;
    link.href = URL.createObjectURL(new Blob([result.pdf], { type: 'application/pdf' }));
    try {
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }
  }

  return { prepareElement, filename, download };
}

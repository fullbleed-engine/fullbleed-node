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

// Walk the live tree and its inert clone in lockstep. Do not read styles from
// an omitted subtree or perform layout-affecting writes to the source.
function copyPresentation(element, clone, omit, invalid) {
  if (!element.isConnected || element.ownerDocument !== document || element instanceof HTMLTemplateElement) {
    invalid('copyStyles requires a mounted HTML element in this document.');
  }
  // Classes keep visually distinct cells distinct even on engine versions
  // that cache table styles by tag and class. Preserve all author classes.
  const rules = new Map();
  const pending = [[element, clone]];
  while (pending.length) {
    const [source, target] = pending.pop();
    if (source.matches(omit)) {
      target.remove();
      continue;
    }
    const style = getComputedStyle(source);
    if (style.display === 'none' || style.visibility === 'hidden' ||
        style.visibility === 'collapse' || style.contentVisibility === 'hidden') {
      if (source === element) invalid('Choose a visible element to copy styles from.');
      target.remove();
      continue;
    }
    if (source instanceof HTMLElement) {
      const css = declarations(style);
      if (!rules.has(css)) rules.set(css, `fullbleed-print-${rules.size}`);
      target.classList.add(rules.get(css));
    }
    let child = source.lastElementChild;
    let copy = target.lastElementChild;
    while (child) {
      pending.push([child, copy]);
      child = child.previousElementSibling;
      copy = copy.previousElementSibling;
    }
  }
  return Array.from(rules, ([css, name]) => `.${name}{${css}}\n`).join('');
}

// Share DOM and download behavior without importing a second copy of the
// renderer. Let each entry point supply its own FullbleedError constructor.
export function elementTools(invalid) {
  // Import directly into the inert template document so copying an image or a
  // custom element cannot cause a request or execute a component constructor.
  const omit = '[hidden],[data-fullbleed-skip],[data-fullbleed-status],script,style,link,base,meta,iframe,embed,object,' +
    'noscript,template,button,input,textarea,select,canvas,audio,video,source,track';
  function prepareElement(element, { assets, css = '', copyStyles = false } = {}) {
    if (typeof copyStyles !== 'boolean') invalid('copyStyles must be a boolean.');
    if (typeof css !== 'string') invalid('css must be a string.');
    if (typeof HTMLElement === 'undefined' || !(element instanceof HTMLElement) || element === document.documentElement ||
        element === document.body) invalid('Choose one HTML element or template to print.');
    const template = document.createElement('template');
    const fragment = template.content;
    const isTemplate = element instanceof HTMLTemplateElement;
    if (!isTemplate && element.matches(omit)) invalid('Choose a printable element.');
    const node = fragment.ownerDocument.importNode(isTemplate ? element.content : element, true);
    fragment.append(node);
    if (copyStyles) css = copyPresentation(element, node, omit, invalid) + css;
    else {
      for (const el of fragment.querySelectorAll(omit)) el.remove();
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

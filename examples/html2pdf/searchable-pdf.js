// SPDX-License-Identifier: MIT
// A small migration helper for the classic Fullbleed script. See START.md.
(() => {
  const formats = new Map([
    ['a4', [595.28, 841.89]], ['a5', [419.53, 595.28]],
    ['letter', [612, 792]], ['legal', [612, 1008]],
  ]);
  const units = new Map([['mm', 72 / 25.4], ['cm', 72 / 2.54], ['in', 72], ['pt', 1]]);

  function checkKeys(value, allowed, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError(`Expected an object for ${name}.`);
    }
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) {
        throw new TypeError(`Unsupported ${name} option “${key}”. Remove it or translate it to print CSS.`);
      }
    }
  }

  function pageCss(options = {}) {
    checkKeys(options, ['filename', 'margin', 'jsPDF'], 'export');
    const { jsPDF = {}, margin = 0 } = options;
    checkKeys(jsPDF, ['format', 'orientation', 'unit'], 'jsPDF');
    const { format = 'a4', orientation = 'portrait', unit = 'mm' } = jsPDF;
    const paper = typeof format === 'string' && formats.get(format.toLowerCase());
    const scale = units.get(unit);
    if (!paper) throw new RangeError('Choose A4, A5, letter or legal.');
    if (!scale) throw new RangeError('Use mm, cm, in or pt for the margin.');
    if (typeof orientation !== 'string' || !/^(p|portrait|l|landscape)$/i.test(orientation)) {
      throw new RangeError('Use portrait or landscape orientation.');
    }
    const [width, height] = /^l/i.test(orientation) ? [paper[1], paper[0]] : paper;

    const values = Array.isArray(margin) ? Array.from(margin) : [margin];
    if ((Array.isArray(margin) && ![2, 4].includes(values.length)) ||
        values.some(n => !Number.isFinite(n) || n < 0)) {
      throw new RangeError('Use one nonnegative margin or a pair or four numbers.');
    }
    // html2pdf.js orders a four-value array top, left, bottom, right.
    const [top, left = top, bottom = top, right = left] = values.map(n => n * scale);
    if (width - left - right < 1 || height - top - bottom < 1) {
      throw new RangeError('Leave space for the document inside the margins.');
    }
    const sides = [top, right, bottom, left].map(n => `${Number(n.toFixed(4))}pt`);
    return `@page { size: ${width}pt ${height}pt; margin: ${sides.join(' ')} }`;
  }

  async function render(element, options = {}, print = {}) {
    const page = pageCss(options);
    checkKeys(print, ['css', 'copyStyles', 'assets', 'fonts', 'previewDpi', 'signal', 'maxPages'], 'print');
    const { css = '', copyStyles = true, ...rest } = print;
    if (typeof css !== 'string') throw new TypeError('Use a string for print CSS.');
    if (!window.Fullbleed?.renderElement) throw new Error('Load fullbleed.js before rendering.');
    return window.Fullbleed.renderElement(element, {
      ...rest, copyStyles, css: `${page}\n.html2pdf__page-break { break-after: page }\n${css}`,
    });
  }

  async function save(element, options = {}, print = {}) {
    const result = await render(element, options, print);
    window.Fullbleed.download(result, options.filename ?? 'document.pdf');
    return result;
  }

  window.SearchablePdf = Object.freeze({ pageCss, render, save });
})();

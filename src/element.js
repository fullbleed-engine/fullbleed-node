// SPDX-License-Identifier: MIT
// Share DOM and download behavior without importing a second copy of the
// renderer. Let each entry point supply its own FullbleedError constructor.
export function elementTools(invalid) {
  // Serialize the selected markup, not the live page or its computed styles.
  // Import directly into the inert template document so copying an image or a
  // custom element cannot cause a request or execute a component constructor.
  const omit = '[hidden],[data-fullbleed-skip],[data-fullbleed-status],script,style,link,base,meta,iframe,embed,object,' +
    'noscript,template,button,input,textarea,select,canvas,audio,video,source,track';
  function markup(element, assets) {
    if (!(element instanceof HTMLElement) || element === document.documentElement ||
        element === document.body) invalid('Choose one HTML element or template to print.');
    const template = document.createElement('template');
    const fragment = template.content;
    const isTemplate = element instanceof HTMLTemplateElement;
    if (!isTemplate && element.matches(omit)) invalid('Choose a printable element.');
    const node = fragment.ownerDocument.importNode(isTemplate ? element.content : element, true);
    fragment.append(node);
    for (const el of fragment.querySelectorAll(omit)) el.remove();
    for (const img of fragment.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (src.startsWith('assets/') && assets && Object.hasOwn(assets, src.slice(7))) continue;
      if (!/^data:image\/(?:png|jpeg|svg\+xml)[;,]/i.test(src)) {
        invalid('Use an inline picture or mark it data-fullbleed-skip. Web images are not fetched.');
      }
    }
    return template.innerHTML;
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

  return { markup, filename, download };
}

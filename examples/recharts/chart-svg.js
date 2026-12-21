// SPDX-License-Identifier: MIT
/** Capture one trusted, mounted Recharts bar/line plot. Disable animations first. */
export function chartSvg(container) {
  const plots = container?.querySelectorAll('svg.recharts-surface');
  if (plots?.length !== 1) throw new Error('Mount one chart before exporting.');
  const plot = plots[0];
  const { width, height } = plot.viewBox.baseVal;
  if (!(width > 0 && height > 0) ||
      !plot.querySelector('.recharts-bar-rectangle path[d], .recharts-line-curve[d]')) {
    throw new Error('Wait for the chart to finish drawing.');
  }

  // Keep the drawing in its original coordinate space, even on narrow screens.
  const svg = plot.cloneNode(true);
  svg.removeAttribute('style');
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);

  // Recharts offsets ordinary tick labels with <tspan dy="0.71em">.
  // Record each baseline in SVG units so printing needs no browser font metrics.
  const originals = plot.querySelectorAll('text');
  svg.querySelectorAll('text').forEach((text, i) => {
    const tick = text.firstElementChild;
    if (!tick || tick.localName !== 'tspan' || text.childElementCount !== 1 ||
        tick.children.length || tick.hasAttribute('y') || !text.hasAttribute('y')) return;
    const dy = /^(-?[\d.]+)(em|px)?$/.exec(tick.getAttribute('dy') ?? '0');
    if (!dy) return;
    const size = parseFloat(getComputedStyle(originals[i]).fontSize);
    const y = Number(text.getAttribute('y')) + Number(dy[1]) * (dy[2] === 'em' ? size : 1);
    if (!Number.isFinite(y)) return;
    text.setAttribute('font-size', size);
    text.setAttribute('y', y);
    if (tick.hasAttribute('x')) text.setAttribute('x', tick.getAttribute('x'));
    text.textContent = tick.textContent;
  });
  return svg.outerHTML;
}

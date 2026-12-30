// SPDX-License-Identifier: MIT
// The converter preserves content. These rules set the design of the printed page.
const styles = {
  atlas: { display: '"DM Serif Display"', ink: '#113f3d', accent: '#b34026', wash: '#eff5f0', line: '#b0cfbf', weight: 400 },
  studio: { display: '"Bebas Neue"', ink: '#13255b', accent: '#204ac0', wash: '#eef2ff', line: '#bcc9eb', weight: 400 },
  ink: { display: 'Inter', ink: '#16191b', accent: '#303438', wash: '#f3f3f3', line: '#c0c0c0', weight: 700 },
};
const sizes = { compact: 10, regular: 11.5, large: 13 };
export const defaults = { theme: 'atlas', paper: 'A4', size: 'regular', numbers: true };

export function stylesheet(options = {}) {
  const { theme, paper, size, numbers } = { ...defaults, ...options };
  if (!Object.hasOwn(styles, theme) || !Object.hasOwn(sizes, size) ||
      !['A4', 'Letter'].includes(paper) || typeof numbers !== 'boolean') throw new Error('Invalid print settings.');
  const { display, ink, accent, wash, line, weight } = styles[theme];
  const body = sizes[size], heading = theme === 'studio' ? 3.9 : theme === 'ink' ? 2.6 : 3.15;
  return `@page {
  size: ${paper};
  margin: 46pt 51pt 48pt;
  ${numbers ? `@bottom-center { content: counter(page) "  /  " counter(pages); font: 9pt Inter; color: ${ink}; }` : ''}
}
body { margin: 0; font-family: Inter; color: #202c32; line-height: 1.45; font-size: ${body}pt; overflow-wrap: anywhere; }
h1, h2, h3, h4, h5, h6 {
  font-family: ${display}; line-height: 1.1; color: ${ink}; font-weight: ${weight};
  margin: 17pt 0 8pt; break-after: avoid;
}
h1 { font-size: ${(heading * body).toFixed(2)}pt; margin: 0 0 9pt; }
h2 { font-size: ${(heading * body * 0.60).toFixed(2)}pt; }
h3, h4, h5, h6 { font-size: ${(heading * body * 0.47).toFixed(2)}pt; }
h1:first-child, h2:first-child { margin-top: 0; }
p { margin: 0 0 8pt; }
.subtitle { color: ${accent}; font-weight: 700; font-size: ${body - 1}pt; letter-spacing: 1pt; margin-bottom: 7pt; }
.caption { font-size: ${body - 1}pt; color: #536663; }
blockquote { border-left: 3pt solid ${accent}; background-color: ${wash}; margin: 12pt 0; padding: 9pt 12pt; color: ${ink}; }
.item { margin: 4pt 0; }
.item > strong:first-child { color: ${accent}; }
.center, .picture { text-align: center; }
.right { text-align: right; }
.picture { margin: 14pt 0 12pt; line-height: 1; }
img { max-width: 100%; height: auto; vertical-align: middle; }
table { border-collapse: collapse; width: 100%; font-size: ${body - 1}pt; margin: 5pt 0 12pt; }
th, td { padding: 7pt 8pt; text-align: left; vertical-align: top; border-bottom: 0.6pt solid ${line}; }
th { background-color: ${ink}; color: white; font-weight: 700; }
td p, th p { margin: 0; font-size: ${body - 1}pt; }
tr { break-inside: avoid; }
.new-page { break-before: page; }
`;
}

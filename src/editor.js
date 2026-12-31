// SPDX-License-Identifier: MIT
// Common print themes. Editor input is never interpolated here.
const invalid = message => { throw new TypeError(message); };
const themes = {
  field:  ['#123f3b', '#126754', '#edf5ef', '"DM Serif Display"'],
  studio: ['#182548', '#bd431c', '#fff1dd', '"DM Serif Display"'],
  ink:    ['#141414', '#333333', '#efefef', 'Inter'],
};

export function stylesheet(paper, theme, css) {
  if (!['A4', 'Letter'].includes(paper)) invalid('Use A4 or Letter for paper.');
  if (typeof theme !== 'string' || !Object.hasOwn(themes, theme)) invalid('Use field, studio or ink for theme.');
  if (typeof css !== 'string') invalid('Provide print CSS as a string.');
  const [ink, accent, wash, display] = themes[theme];
  return `@page {
  size: ${paper}; margin: 19mm 19mm 20mm;
  @bottom-right { content: counter(page) "   /   " counter(pages); font: 8pt Inter; color: ${ink}; }
}
body { margin: 0; color: ${ink}; font: 11pt/1.5 Inter; }
h1, h2, h3, h4, h5, h6 { margin: 16pt 0 7pt; line-height: 1.18; break-after: avoid; }
h1 { margin-top: 0; font-family: ${display}; font-size: 32pt; font-weight: ${theme === 'ink' ? 700 : 400}; }
h2 { font-size: 17pt; }
h3 { font-size: 13pt; color: ${accent}; }
h4, h5, h6 { font-size: 11pt; }
p { margin: 0 0 8pt; }
strong { font-weight: 700; }
em { font-family: "DM Serif Display"; font-style: italic; }
u { text-decoration: underline; }
s { text-decoration: line-through; }
a { color: ${accent}; text-decoration: underline; }
mark { background: #ffeb99; }
ul, ol { margin: 4pt 0 10pt; padding-left: 18pt; }
li p, td p, th p { margin: 0; }
li { margin-bottom: 4pt; }
blockquote { margin: 14pt 0; padding: 10pt 12pt; border-left: 3pt solid ${accent}; background: ${wash}; }
blockquote p:last-child { margin-bottom: 0; }
code { font-family: monospace; font-size: 10pt; background: ${wash}; }
pre { margin: 10pt 0; padding: 9pt; background: ${wash}; white-space: pre-wrap; overflow-wrap: anywhere; }
hr { margin: 14pt 0; border: 0; border-top: 1pt solid ${accent}; }
table { width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10pt; }
th, td { padding: 6pt 7pt; text-align: left; vertical-align: top; border: .6pt solid ${ink}; }
th { background: ${ink}; color: white; font-weight: 700; }
tr { break-inside: avoid; }
img { max-width: 100%; height: auto; }
.fb-task { padding: 5pt 0; border-bottom: .5pt solid ${accent}; }
.fb-check { color: ${accent}; font-size: 9pt; font-weight: 700; }
.fb-page { break-before: page; }
${css}`;
}

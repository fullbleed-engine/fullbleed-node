// SPDX-License-Identifier: MIT
export const sample = `# A field guide to dusk

**Estuary notebook**  /  Field study 07

The most interesting hour on the shore begins when the sun slips behind the hills. Stay a little longer and watch the landscape change in three acts.

## The evening watch

| Stage | Local time | Look for |
| :--- | ---: | :--- |
| Golden hour | 18:10 | Copper light on reeds |
| Blue hour | 18:55 | A ribbon of silver water |
| First stars | 19:24 | Venus above the inlet |

> Look away from the horizon. The last light often catches the water at your feet.

## What to bring

- A pocket notebook and a soft pencil
- A red light to preserve night vision
- A warm layer for the walk home

## One last sketch

Draw the shoreline twice, ten minutes apart. Leave the sky blank and shade in only the reflections. Which shapes disappear first?

---

*Little Heron Observatory · Spring field series*
`;

export const overrides = `/* Add your own print rules below. */
h1 {
  letter-spacing: -0.5pt;
}
`;

const themes = {
  field: { ink: '#173e37', accent: '#b94223', tint: '#f7eee3', title: '"DM Serif Display"', rule: '5pt' },
  studio: { ink: '#202c58', accent: '#1743c2', tint: '#edf0fb', title: '"Bebas Neue"', rule: '2pt' },
  ink: { ink: '#141414', accent: '#222222', tint: '#f3f3f3', title: 'Inter', rule: '1pt' },
};

export function stylesheet(theme, size, font, custom, excerpt = false) {
  const { ink, accent, tint, title, rule } = themes[theme];
  const titleSelector = excerpt ? 'body > h2:first-child, body > h3:first-child, body > h4:first-child, body > h5:first-child, body > h6:first-child' : '';
  const face = font ? `@font-face { font-family: LocalBody; src: url("assets/${font}"); }\n` : '';
  return `${face}@page {
  size: ${size};
  margin: 49pt 50pt 52pt;
  @bottom-center { content: counter(page) "  /  " counter(pages); font-family: Inter; font-size: 9pt; color: ${ink}; }
}
body { margin: 0; color: ${ink}; font-family: ${font ? 'LocalBody' : 'Inter'}; font-size: 11.5pt; line-height: 1.52; overflow-wrap: anywhere; }
p { margin: 0 0 12pt; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; line-height: 1.12; }
h1${titleSelector ? ', ' + titleSelector : ''} { font-family: ${title}; font-size: ${theme === 'studio' ? 43 : 39}pt; font-weight: 400; border-top: ${rule} solid ${accent}; padding-top: 16pt; margin: 0 0 10pt; }
h2 { font-family: ${title}; font-size: 21pt; font-weight: 400; margin: 18pt 0 9pt; }
h3 { font-size: 14pt; margin: 15pt 0 6pt; }
strong { color: ${accent}; }
ol, ul { padding-left: 18pt; margin: 6pt 0 12pt; }
li { margin: 0 0 3pt; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; margin: 8pt 0 16pt; }
tr { break-inside: avoid; }
th, td { text-align: left; padding: 7pt 9pt; border-bottom: 0.6pt solid #ccd4cf; }
th { color: white; background: ${ink}; }
blockquote { background: ${tint}; border-left: 3pt solid ${accent}; margin: 16pt 0; padding: 12pt 16pt; }
blockquote p { margin: 0; }
hr { border: 0; border-top: 1pt solid #bac7c1; margin: 18pt 0 10pt; }
code { font-size: 9.5pt; background: ${tint}; }
pre { ${excerpt ? 'break-inside: avoid; ' : ''}white-space: pre-wrap; overflow-wrap: anywhere; background: ${tint}; padding: 10pt; margin: 9pt 0; }
img { max-width: 100%; max-height: 430pt; height: auto; }
${custom}
`;
}

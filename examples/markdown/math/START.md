## Edit a formula

Keep the dollar signs and change the TeX in `document.md`, then run
`npm run render` again. For example, try `$x^2$` in a sentence or
`$$\frac{a}{b}$$` on its own line. Fences marked `math` work too.

The same MathJax converter used by the browser is bundled as `math.mjs`
with license notices. The PDF contains vector outlines. Keep the Markdown
for editable equations. This supports common TeX and AMS expressions, with
up to 80 formulas and 1,024 characters each. Use separate blocks for long
equations. To print the source as ordinary Markdown, set `math` to `false`
in `assets.json`.

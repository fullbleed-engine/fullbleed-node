# Print a saved Jupyter notebook

Run these commands in the extracted folder with Node.js 22 or newer. The first
command downloads the locked dependencies. Subsequent renders work offline.

```sh
npm ci --ignore-scripts
node render.mjs harbor.ipynb harbor.pdf
node render.mjs path/to/my.ipynb report.pdf
```

Use a new output file each time. This archive includes the public, simulated
[Harbor Transit example](https://github.com/fullbleed-engine/fullbleed-official/tree/master/packages/fullbleed-notebook)
and your print options. Supply your own notebook separately. Saved text and
pictures can contain sensitive information. Check the PDF before sharing.

- Edit `settings.json` to set `mode` to `report` (results), `review` (code and results) or `source` (code). All modes include Markdown and plain raw cells.
- `paper` accepts `A4` or `Letter`. `range` accepts a string like `"1,3-6"` counting every cell from 1, or `""` for all cells. Clear the range when switching to a shorter notebook.
- Edit `print.css` for colors, fonts, type sizes and page rules. Leave `PAPER_SIZE` in place to use your settings.

The converter reads saved nbformat 4 content without executing cells or fetching
linked assets. It prints Markdown, simple rectangular data frames, embedded PNG
and JPEG pictures, streams, errors and plain text. Raw HTML in Markdown and math
print as source. Widgets, JavaScript, SVG and arbitrary HTML outputs need a static
alternative. Read the warnings and check wide tables and long lines visually.
Removal tags and cells hidden through Jupyter metadata still apply in review mode.
Limits include 8 MiB per notebook, 2,000 cells, 50 pictures, 20 million total
image pixels, 400,000 text characters and 40 pages.

[Fullbleed for Node](https://github.com/fullbleed-engine/fullbleed-node) ·
[Python and nbconvert](https://github.com/fullbleed-engine/fullbleed-official/tree/master/packages/fullbleed-notebook)

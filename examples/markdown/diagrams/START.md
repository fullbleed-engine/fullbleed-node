## Editing Mermaid diagrams

This export includes a lockfile. Use `npm ci --ignore-scripts` to install the
pinned packages. Edit the `mermaid` code blocks in `document.md` and run
`npm run render` to rebuild the diagrams and the PDF locally.

The converter in `diagrams.mjs` uses beautiful-mermaid for a subset of flowcharts,
sequence, state, class and entity relationship diagrams. Use short labels,
up to six diagrams, each at most 80 lines and 8,192 characters. Omit custom
styles, configuration and click actions. Check labels and arrows in the PDF.
Set `"diagrams": false` in `assets.json` to print the source instead.

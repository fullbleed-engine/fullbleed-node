# Print your JSON Resume

Use Node.js 22 or newer. Open the extracted folder in a terminal and run

```sh
npm ci --ignore-scripts
npm run pdf
```

Open `resume.pdf`. Edit `resume.json`, then run `node render.mjs resume.json revised.pdf`.
Choose a new filename each time. Installation needs a network connection.
Once installed, rendering works offline.

Choose `atelier`, `signal` or `classic` for `theme` in `settings.json`.
Set `paper` to `A4` or `Letter`. Edit `theme.mjs` for typography, layout and
section ordering. The `render(resume)` export returns standalone HTML for
JSON Resume tools. The PDF command uses Fullbleed directly with bundled fonts.
Browser typography can differ from the PDF.

Keep your source files private. JSON and project exports contain all fields,
including details the layout skips. See the [editor and supported fields](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/resume)
before sharing. Only text is printed. Photos, metadata and custom extensions
stay in the source. Review every page. A PDF can contain sensitive information.

This example uses [Fullbleed](https://github.com/fullbleed-engine/fullbleed-node)
0.18.0 with engine 2.5.51. The template requires `basics.name`.
It limits input to 128 KiB, 160 items per list and 12 pages.

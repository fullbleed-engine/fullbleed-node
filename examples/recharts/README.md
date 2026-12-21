# Export Recharts to PDF in React

[Edit a chart](https://fullbleed-engine.github.io/fullbleed-node/recharts/) ·
[Open the example PDF](https://fullbleed-engine.github.io/fullbleed-node/recharts/cycling.pdf) ·
[Download the source ZIP](https://fullbleed-engine.github.io/fullbleed-node/recharts/recharts-project.zip)

Choose **Bay Trail**, set **Jan** to **6000** and download the PDF. January
becomes the busiest month. The annual total changes to 42,040 and the table
shows the same January value as the blue bar. The locations and counts are
fictional. All rendering happens locally.

## Run the example

Extract the project or start in `examples/recharts` with Node.js 22 or newer.
Build the site and start the local server with two commands.

```sh
npm ci --ignore-scripts
npm start
```

Open [the local editor](http://127.0.0.1:8090/). Restart after editing the
source, or run `npm run build` to regenerate `site/` for static hosting.
The lockfile pins React 19.3.1,
Recharts 3.11.3 and Fullbleed 0.16.0. The build copies the browser worker,
fonts, WebAssembly engine and license notices into the site.

## Use an existing chart

Install `fullbleed` in your React app, run
`npx fullbleed-browser-assets public/fullbleed` and copy
[chart-svg.js](chart-svg.js) into the app. Serve `public/` at the root on
localhost or HTTPS. For a subpath, change `assetBaseUrl` to the same-origin
directory containing the copied assets, with a trailing slash.

Put a ref on a div around one mounted chart. Set `isAnimationActive={false}`
on every series. Once the marks and labels are present, run this in a click
handler or an effect. See [app.jsx](app.jsx) for a working example that waits
for all 12 points and cancels stale exports when the inputs change.

```js
import { createRenderer } from 'fullbleed/browser';
import { chartSvg } from './chart-svg.js';

const renderer = createRenderer({ assetBaseUrl: '/fullbleed/' });

export async function chartPdf(ref) {
  const html = chartSvg(ref.current);
  const { pdf } = await renderer.renderPdf({
    html, css: '@page { size: A4; margin: 12mm }',
  });
  return new Blob([pdf], { type: 'application/pdf' });
}
```

The helper reads a bar or line chart's mounted SVG. It keeps the viewBox
and resolves the vertical offset on ordinary single-line ticks. Use fixed
chart dimensions that fit your paper and explicit SVG colors and font sizes.
In this example the chart is 686 by 226 units, even on a phone. Site
stylesheets, HTML tooltips and legends stay in the app. The report draws
its own legend and includes all values as text.

This recipe targets the pinned Recharts markup. Check the selectors when
upgrading. Custom shapes, HTML inside SVG, multiline labels, animations and
external images need separate handling. Use only trusted components and
markup. The helper does not sanitize arbitrary SVG.

## Reprint the saved HTML in Node.js

In this fixture, rendering the chart with React's `renderToStaticMarkup`
produced an empty wrapper. **Save HTML** keeps the mounted chart as inline
SVG alongside the data table, print CSS and illustration. The saved document
is a snapshot. Change the data in React and export again to update the plot.

Place `cycling.html` in the extracted project and run `npm run sample`.
[The Node script](sample.mjs) writes `cycling.pdf` and refuses to overwrite
an existing file. Or run the CLI in a fresh directory beside `cycling.html`.

```sh
npx fullbleed@0.16.0 render cycling.html
```

For a different page design, edit [report.js](report.js). Keep the rendered
SVG and the table tied to one dataset and insert only trusted, escaped values.
See [data.js](data.js) for the fictional stations and count validation.

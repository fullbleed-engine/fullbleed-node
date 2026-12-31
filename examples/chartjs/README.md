# Weekly report maker with Chart.js and Fullbleed

[Make a report](https://fullbleed-engine.github.io/fullbleed-node/chartjs/) ·
[Get the source ZIP](https://fullbleed-engine.github.io/fullbleed-node/chartjs/chartjs-starter.zip) ·
[See an example PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.25.0/bayline.pdf)

Change **Report details** to choose your start date and labels. Paste a
seven-row, two-column block from a spreadsheet into any count field. Omit
headers and thousands separators. Use whole counts from 0 to 9,999. Use
**Download PDF** to save one US Letter page. The sample ferry data is fictional.

## Run locally

Use Node.js 22.12+ or 24. From the extracted folder run these commands.

```sh
npm ci
npm test
npm run dev
```

Open the local URL printed by Vite. Use `npm run build` to create a static
site in `dist/`. Serve that directory over HTTPS or localhost.

## Change the document

- `model.mjs` validates the date and counts, sums the columns and computes
  the weekend share even when the first day is a Wednesday.
- `index.html` groups everything that prints under `#report`. The editor
  stays outside that element.
- `app.js` uses Chart.js with animations off and a pixel ratio of 2.
  `downloadPdf` from `fullbleed/download` captures the finished canvas as
  one PNG with `copyCanvas: true`. The labels, table and summary remain text.
  Edits cancel an active download.
- `report.css` styles the document. `screen.css` controls only the editor.
  Always include the [bundled license notices](./notices.mjs) when hosting.

Data stays in the current tab. There is no autosave. The PDF contains all
the values displayed in the report. Browser drawing differences can affect
chart pixels. Use a stable chart and review the PDF before sharing.

[Canvas limits, print styles and supported inputs](https://github.com/fullbleed-engine/fullbleed-node/blob/v0.25.0/docs/browser.md#export-a-chartjs-dashboard)

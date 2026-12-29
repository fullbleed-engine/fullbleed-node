# Make a project estimate with JavaScript

[Open the estimate maker](https://fullbleed-engine.github.io/fullbleed-node/estimate/) ·
[View a sample PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.22.0/estimate.pdf) ·
[Add a PDF button to an app](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md)

Edit the client, issue date, hours or rate to create a one-page A5 estimate.
A worker renders a PNG of the printed page after each edit. The download
uses the same document and print rules. Form entries stay in memory, and
refreshing the page restores the sample.

## Run locally

Use Node.js 22.12+ or 24. In the extracted directory, run the following.

```sh
npm ci
npm run dev
```

Open the local address shown by Vite. Change the sample details, including
the date, and click **Download PDF**. Search for the client's name in
`estimate.pdf`. Select **Reset** to recover the example.

## Make it yours

- Edit the form and the printable `<template>` in `index.html`. Keep inputs
  outside the template. The printable content consists of regular text,
  headings and tables.
- Map fields in `fillEstimate` in `main.js`. Use `textContent` for user input.
  This example uses whole hours, integer cents and USD. It includes no taxes,
  payment processing or saved client records.
- Edit `estimate.css` to change the PDF. `styles.css` controls the editor.
  The project imports the print CSS as text with Vite's `?raw` suffix.
- The first preview loads the engine and fonts. `renderElement` renders
  a preview, and `downloadPdf` requests a download. Editing a field cancels
  the previous job. Neither call needs an API key.

## Deploy

Use `npm run build`, then serve all of `dist/` over HTTPS or localhost.
For a subdirectory like `/tools/`, run `npm run build -- --base /tools/`.
Use `npm run preview` to check the production build locally. Keep the
bundled license notices. This example uses a blob worker and WebAssembly.

MIT licensed. The engine, dependencies and fonts retain their own notices.

# Fullbleed browser starter

A complete static web application: editable HTML/CSS templates, a designed invoice
and three-page report, local PDF/PNG rendering, cancellation, and downloads.
The sample records and amounts are fictional. MIT licensed.

## Run

Use Node.js 22.12 or newer for installation and builds:

```sh
npm ci
npm run dev
```

Upgrading an older checkout? If the previous copy command created
`public/fullbleed/`, move that directory outside `public/` before starting
Vite. Keep a backup of any custom files. Fresh checkouts need no copy step.

Open the localhost URL printed by Vite. The first preview loads the engine and
fonts from that server. Each render runs in a fresh Web Worker; the starter does
not upload document inputs to a PDF service. Nothing persists after a reload.

## Make your template

Change the invoice fields, or open **Edit the HTML & CSS** below the preview.
Use **Save HTML** and **Save CSS** to download the selected template's current
source, including your edits and any placeholders. Saving does not require a
successful PDF render. The files are named `invoice.html` / `invoice.css` or
`report.html` / `report.css`; put them in the project's `src/` folder to use them
after a reload. The downloads contain template source, not the values filled
into the last PDF. You can also edit these files directly:

- `src/invoice.html` and `src/invoice.css`
- `src/report.html` and `src/report.css`

Invoice HTML uses `{{customer}}` and `{{reference}}`; print CSS uses `{{ink}}`.
`src/main.js` replaces these values, escapes text, bounds rendering, handles
errors, and releases old PDF/preview Blob URLs. The sample line items, totals,
addresses, and dates are fixed. Add your own structured data and calculations
when adapting it for real documents.

Use [supported Fullbleed print CSS](https://docs.fullbleed.dev/css-coverage/).
Document scripts do not run. Supply custom image/font bytes through the SDK's
`assets` and `fonts` options; document URLs do not trigger browser fetches.

## Let an HTML invoice grow

Add or remove rows inside `src/invoice.html`'s `<tbody>` and update both sample
totals. The HTML sample does not calculate amounts. Its stylesheet lets the table
continue onto new pages, repeats column headings, and prints `Page N of M` in the
page margin. The `.closing` group keeps totals and payment details together; it
can move to the next page when there is not enough room.

Keep the flowing `@page` margins and automatic `.page` height when adapting this
layout. The invoice check covers the short sample, 24 rows, wrapped descriptions,
empty rows and page-boundary cases, including final PDF text bounds and every
displayed preview.

## Build and deploy

```sh
npm run build
npm run preview
```

Deploy the whole `dist/` directory to a static host over HTTPS. It needs no Node
server. The build uses relative URLs and supports a nested deployment path.
The [Vite plugin](https://github.com/fullbleed-engine/fullbleed-node/blob/v0.20.0/docs/vite.md)
serves the worker and fonts during development. It includes the verified runtime
and licenses in the production build. Keep them together and rebuild after
a package upgrade.

Browsers need Web Workers, WebAssembly, and Web Crypto. Local development works
on localhost; production needs HTTPS. The starter renders one job at a time,
with a 30-second deadline and 20-page limit. It exposes ordinary PDF generation
and previews, not PDF/A, PDF/UA, PDF/X, or VDP options.

The [browser API and hosting guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/browser.md)
explains CSP, custom assets, structured errors, and browser worker lifecycle limits.

## Versions and verification

The lockfile pins Fullbleed npm 0.20.0 / engine 2.5.51 and Vite 8.3.2.
The browser SDK is covered by the [versioned release evidence](https://github.com/fullbleed-engine/fullbleed-node/releases/tag/v0.20.0).
The repository's starter check builds this app, serves it below `/nested/demo/`,
downloads actual PDFs, checks their text and page size, exercises editing and
cancellation, and captures desktop/mobile screenshots. Playwright WebKit is not
branded Safari certification.

See the [public walkthrough](https://docs.fullbleed.dev/guides/browser-pdf/) or
the [source repository](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/browser).

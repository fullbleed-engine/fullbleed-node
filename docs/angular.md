# Download an Angular template as a PDF

Print one element from an Angular app. The standalone `FullbleedDownload` directive
takes a template reference. It snapshots the rendered text and markup when someone
clicks the button, so bindings, `@if` and `@for` work without a second HTML template.
The browser worker creates the PDF on the device. You host the worker and its files.

[Try the workshop pass](https://fullbleed-engine.github.io/fullbleed-node/angular/) ·
[Get the Angular project](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.21.0/angular-pass.zip) ·
[Open the sample PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.21.0/pass.pdf)

![A workshop pass for a botanical inks session](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.21.0/pass.png)

The [workshop example](../examples/angular/) imports the same `pass.css` for the
screen and the worker. Look at `src/app.html` for the printable region and
`src/main.ts` for the selected session, guest name and filename.

## 1. Serve the worker with your app

From an Angular CLI app that publishes `public/` at its base URL, run the following commands.

```sh
npm install fullbleed@0.21.0
npx fullbleed-browser-assets public/fullbleed
```

Run the copy command again when upgrading Fullbleed. To automate it, put
`"prestart": "fullbleed-browser-assets public/fullbleed"` and the same command
under `prebuild` in `package.json` if you use `npm start` and `npm run build`.
For a custom assets directory, publish the complete copied folder, including
notices. Serve `.wasm` as `application/wasm` over HTTPS or localhost.

## 2. Reference an element from a button

```ts
import { Component, signal } from '@angular/core';
import { FullbleedDownload, type FullbleedOptions } from 'fullbleed/angular';

@Component({
  selector: 'app-receipt',
  standalone: true,
  imports: [FullbleedDownload],
  template: `
    <article #receipt>
      <h1>Studio receipt</h1>
      <p>{{ customer() }} · Paid in full</p>
      <p data-fullbleed-skip>Shown on screen only</p>
    </article>

    <button type="button" #pdf="fullbleedDownload"
            [fullbleedDownload]="receipt" [fullbleedOptions]="print"
            [disabled]="pdf.loading()">
      {{ pdf.loading() ? 'Preparing…' : 'Download receipt' }}
    </button>
    @if (pdf.loading()) {
      <button type="button" (click)="pdf.cancel()">Cancel</button>
    }
    @if (pdf.error(); as error) {
      <p role="alert">{{ error.message }}</p>
    }
  `,
})
export class Receipt {
  readonly customer = signal('Mira Chow');
  readonly print: FullbleedOptions = {
    fileName: 'receipt.pdf',
    css: '@page { size: 4in 6in; margin: 0.3in } h1 { color: #135444 }',
  };
}
```

Use `<app-receipt />` in the parent after adding `Receipt` to its imports.
A button with only `[fullbleedDownload]="receipt"` uses `document.pdf` and
the default print styles.

## Style the paper

For a canvas chart, set `copyCanvas: true` in `fullbleedOptions` and wait for
the chart to finish drawing. This includes the pixels as a PNG. By default,
canvases are skipped. [Chart.js example and limits](browser.md#export-a-chartjs-dashboard)

Pass normal print CSS in `fullbleedOptions.css`. Target the exported element or
its descendants, including classes from `[class]` bindings. Style rules on the
surrounding application stay outside the snapshot. For a closer match to screen
colors, typography, spacing and borders, add `copyStyles: true`. Explicit print CSS
comes last. Text can wrap differently at the paper width.
[Properties copied from the page](browser.md#reuse-the-pages-styles)

Include values as text inside the exported element. Controls, scripts and elements
marked `data-fullbleed-skip` are omitted. CSS hiding alone does not guarantee
exclusion. Use `@if` to leave private data out. For images use supported inline
data URLs or `<img src="assets/logo.svg">` with `assets: { 'logo.svg': svgBytes }`.
External images are not fetched. Pass custom fonts and assets as immutable byte
arrays. Replace the array when its content changes.

## Loading, retries and routing

- For an app with `<base href="/shop/">` the default asset folder is
  `/shop/fullbleed/`, even on a nested route. Override `assetBaseUrl` with a
  same-origin URL ending in `/`. Check that the server returns the files instead
  of an HTML fallback if startup fails.
- A server can render the component. Worker creation starts on the client on
  demand. The directive requires Angular 20.3, 21 or 22. Other Fullbleed entry
  points do not require Angular. Use an Angular build that links partial
  declarations, such as Angular CLI.
- Repeated clicks during a job are ignored. Angular destroying the button
  cancels pending work. If the document or its print options change during a
  render, the directive rejects the stale download. Retry after the edit.
- Bind `(fullbleedReady)` to receive the render result (including `pages` and
  `pdf`) when the browser is asked to download. The browser controls saving
  the file. `(fullbleedError)` receives a `FullbleedError` with `code` and
  `message`. Cancellation emits neither event.
- To render bytes without asking the browser to download, use
  [`prepareElement` and `createRenderer`](browser.md) directly.

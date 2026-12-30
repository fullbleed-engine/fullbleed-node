# Print a React component to PDF

Use your existing React markup with a print stylesheet. In the browser, attach
a ref to a receipt, report or ticket and print it when the reader clicks.
In Node.js, pass the React element directly. Both entry points are optional.

[Edit a ticket](https://fullbleed-engine.github.io/fullbleed-node/react/) ·
[Download the React project](https://fullbleed-engine.github.io/fullbleed-node/react/fullbleed-react.zip) ·
[Inspect the shared JSX](../examples/react-print/Ticket.jsx) ·
[Print CSS](../examples/react-print/ticket.css)

## Export Recharts

[Try a bike traffic report](https://fullbleed-engine.github.io/fullbleed-node/recharts/)
or [download the React project](https://fullbleed-engine.github.io/fullbleed-node/recharts/recharts-project.zip).
The demo reads a mounted chart, keeps its SVG and adds a table of the same data.
In this example React server rendering alone returns an empty chart wrapper.
Use **Save HTML** to carry the drawn chart into Node.js.
[See the bar and line example](../examples/recharts).

## Style a PDF with Tailwind CSS

With Fullbleed 0.15.0 or newer, set `tailwind: true` in `renderReactPdf`
or pass the `tailwind` prop to `PdfDownloadButton`. The compiler reads
the classes rendered by React. [Try it on a certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/)
and [check which styles print](tailwind.md#what-prints).

## Download from an existing React app

In a project with React and React DOM 18.2 or 19, install Fullbleed 0.14.0 or
newer. Use Node.js 22+ for package tools. With Vite 7 or 8, you can
[add the plugin](vite.md) to handle browser assets automatically. For manual
setup in Next.js, Vite or another app serving `public/` at the root, run

```sh
npm install fullbleed
npx fullbleed-browser-assets public/fullbleed
```

Deploy that directory with your site. Recopy it when updating Fullbleed.
Serve your app over HTTPS or localhost. If your static files live under a
prefix, pass `assetBaseUrl="/my-app/fullbleed/"`. The folder must be on the
same origin and end with a slash.

```jsx
'use client';

import { useRef } from 'react';
import { PdfDownloadButton } from 'fullbleed/react';

const css = `@page { size: A5; margin: 12mm }
  .receipt h2 { color: #165745; font-size: 22pt }
  .total { border-top: 1pt solid #165745; padding-top: 8pt }`;

export default function Receipt({ name = 'Sam' }) {
  const content = useRef(null);
  return <>
    <article ref={content} className="receipt">
      <h2>Thanks, {name}</h2>
      <p className="total">Two tickets · $48.00</p>
      <span data-fullbleed-skip="">Visible in the app only</span>
    </article>
    <PdfDownloadButton targetRef={content} css={css} fileName="receipt.pdf"
      options={{ maxPages: 1 }} className="download">
      Save receipt
    </PdfDownloadButton>
  </>;
}
```

The button serializes the selected HTML on click and uses a Web Worker to
typeset it locally. If the content changes before the download starts, the
button reports an error so the reader can print the revised version. It is a
non-submitting button. Set `pending` to replace the busy label or `disabled`
to prevent clicks. Use `onClick` and `event.preventDefault()` to skip a download.

### How styling works

- React emits `className="total"` as `class="total"`. The `.total` selector in
  the **css string** matches it. React inline styles travel with the markup.
  By default, a CSS module requires print selectors matching its generated
  class names. To reuse a mounted component’s appearance, enable `copyStyles`.

  ```jsx
  <PdfDownloadButton targetRef={content} copyStyles
    css="@page { size: A5; margin: 12mm }" fileName="receipt.pdf" />
  ```

  For custom controls, call `usePdf(content, { copyStyles: true })`. The
  [copied styles](browser.md#reuse-the-pages-styles) include resolved colors,
  type sizes, padding and borders. Print rules follow the generated classes.
  Use a mounted element with stable styles. A change to the copied values
  during a render cancels that download with `DOCUMENT_CHANGED`.
- Set page size, margins and print rules in `css`. Inter is the default
  typeface. [Fonts, images and limits](browser.md) apply to the browser
  render. Set `options={{ assets: { 'logo.png': bytes } }}` for
  `<img src="assets/logo.png" alt="Logo" />`. Put only trusted data in a
  printable subtree. Fullbleed does not fetch image URLs.
- Keep controls outside the ref. Browser serialization skips `hidden`,
  `data-fullbleed-skip`, scripts, stylesheets, form controls, embedded frames,
  and media. Show the values to print as text. Never rely on CSS or
  `aria-hidden` to exclude confidential content. Always leave
  sensitive data out of the subtree. Use an HTML element within the page,
  not `body` or the document root.
- Canvases are omitted by default. Use `<PdfDownloadButton targetRef={content} copyCanvas />`
  or `usePdf(content, { copyCanvas: true })` for [finished charts](browser.md#export-a-chartjs-dashboard).
  Each chart prints as a PNG. Keep searchable totals in HTML alongside it.
  Wait for any animation to finish before downloading.

### Custom controls and previews

Call `usePdf` at the top of a client component with the same ref. Pass
[render options](../src/browser.d.ts) directly, including the optional
`assetBaseUrl` and `fileName`. The hook owns the abort signal. Keep font
and image bytes immutable while a job runs.

```jsx
import { usePdf } from 'fullbleed/react';

export function Controls({ content, css }) {
  const { render, download, loading, cancel, error } = usePdf(content, {
    fileName: 'receipt.pdf', css, previewDpi: 96, maxPages: 1,
  });
  return <>
    <button type="button" disabled={loading} onClick={download}>Save PDF</button>
    <button type="button" disabled={loading} onClick={async () => {
      const result = await render();
      if (result) console.log(result.pages, result.previews[0].byteLength);
    }}>Check page</button>
    {loading && <button type="button" onClick={cancel}>Cancel</button>}
    {error && <p role="alert">{error.message}</p>}
  </>;
}
```

`render()` returns the browser result with PDF bytes and optional PNGs.
`download()` also starts a file download. Both promises resolve to `null`
on cancellation, replacement or failure. Check `error` for a failure. The next
request cancels the previous one, and unmounting cancels pending work.
[The ticket example](../examples/react-print/app.jsx) displays a preview
and releases its Blob URL after an edit or unmount.

## Generate a PDF in Node.js

With `npm install fullbleed react react-dom`, save this as `print.mjs`
and run `node print.mjs`. It uses standard React without a JSX transform.

```js
import { createElement as h } from 'react';
import { writeFile } from 'node:fs/promises';
import { renderReactPdf } from 'fullbleed/react/server';

function Pass({ guest }) {
  return h('h1', { className: 'name' }, 'Guest pass for ', guest);
}
const { pdf } = await renderReactPdf(h(Pass, { guest: 'Ellis Parker' }), {
  css: '@page { size: A5; margin: 16mm } .name { color: #193b73 }',
  maxPages: 1,
});
await writeFile('pass.pdf', pdf, { flag: 'wx' });
```

In a JSX build, use `await renderReactPdf(<Ticket {...record} />, { css })`.
For a [render queue](../examples/render-queue.mjs), call
`queue.renderPdf(prepareReact(<Ticket {...record} />, { css }))`.
Import `prepareReact` from `fullbleed/react/server`. It returns ordinary
render options with static HTML and preserves the other supplied options.

Use this entry point in a Node process with trusted, synchronous components.
[React renders static markup](https://react.dev/reference/react-dom/server/renderToStaticMarkup)
on the calling thread before the Fullbleed worker, queue or process starts.
Fetch data first. A suspended component can print its fallback. Component
code runs with the caller's permissions and outside the renderer timeout.
The server prints the element you pass, including any app-only markup, so
use a dedicated print tree. Browser-only skip attributes apply only to DOM
serialization. Supply print CSS explicitly in either environment.

For document-specific primitives such as `Stack` and `Paragraph`,
[Fullbleed UI](components.md) offers a separate JSX runtime. Pick one
runtime per component file.

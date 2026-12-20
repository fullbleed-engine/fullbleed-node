# Tailwind CSS to PDF

[Try your own HTML](https://fullbleed-engine.github.io/fullbleed-node/tailwind/) ·
[Make a certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/) ·
[Get the working React project](https://fullbleed-engine.github.io/fullbleed-node/react/fullbleed-react.zip) ·
[Read the JSX](../examples/react-print/Certificate.jsx)

With Fullbleed 0.15.0 or newer, use the same class names for a component and
its PDF. Fullbleed compiles the classes in the rendered markup using bundled
Tailwind CSS 4.3.5. There is no separate Tailwind install or project scan.

## Preview your markup

Open the [Tailwind playground](https://fullbleed-engine.github.io/fullbleed-node/tailwind/).
Change `bg-[#ffd44d]` in the event pass, or choose **Your HTML** and paste
your own template. **Download PDF** saves the latest successful print.
**Save source** saves the HTML as plain text, including inline `@page` rules.
To repeat the print, run the command shown below the editor in the same
folder as the saved text file. [What the editor checks](../examples/tailwind)

## Print an HTML file

Save this as `label.html`. It sets the paper size, prints a custom color
and omits the screen hint.

```html
<!doctype html>
<meta charset="utf-8">
<style>@page { size: 4in 2in; margin: 0 }</style>
<article class="h-[192px] bg-[#113f35] p-6 text-white">
  <p class="text-xs font-bold tracking-widest">FORMA / DESIGN STUDIES</p>
  <h1 class="mt-4 font-serif text-4xl">Marin Ellis</h1>
  <p class="mt-2 text-sm">Type &amp; Identity</p>
  <p class="print:hidden">Screen proof</p>
</article>
```

Run this in the same directory with Node.js 22 or later.

```sh
npx fullbleed@0.15.0 render label.html --tailwind
```

Open `label.pdf` and try selecting the name. Change `bg-[#113f35]` to
`bg-[#233d98]` and run the command again with `-o blue.pdf`. Add `--css file.css`
for separate page or brand rules. The CLI accepts `--tailwind` on `render` only.

## Print a React component

In a Node project with React and React DOM 18.2 or 19, install `fullbleed`.
Use your JSX build step to run this module or see the [example build](../examples/react-print/build.mjs).

```jsx
import { writeFile } from 'node:fs/promises';
import { renderReactPdf } from 'fullbleed/react/server';

function Label({ name }) {
  return <article className="h-[192px] bg-[#113f35] p-6 text-white">
    <p className="text-xs font-bold tracking-widest">FORMA / DESIGN STUDIES</p>
    <h1 className="mt-4 font-serif text-4xl">{name}</h1>
    <p className="mt-2 text-sm">Type &amp; Identity</p>
    <p className="print:hidden">Screen proof</p>
  </article>;
}

const { pdf } = await renderReactPdf(<Label name="Marin Ellis" />, {
  tailwind: true, css: '@page { size: 4in 2in; margin: 0 }', maxPages: 1,
});
await writeFile('label.pdf', pdf, { flag: 'wx' });
```

On a mounted component, [copy the browser assets](react.md#download-from-an-existing-react-app)
and put a ref on the printable element. Use
`<PdfDownloadButton targetRef={ref} tailwind css={paper} />` for a download
or `usePdf(ref, { tailwind: true, css: paper })` for programmatic control.
The browser reads the selected markup at print time. The surrounding
stylesheet and computed styles stay on screen. See the
[certificate editor](../examples/react-print/tailwind.jsx) for live preview
and cancellation.

## Use HTML, the render queue or a browser worker

```js
import { renderPdf } from 'fullbleed';
import { prepareTailwind } from 'fullbleed/tailwind';

const document = await prepareTailwind({
  html: '<h1 class="font-serif text-4xl text-emerald-900">Studio notes</h1>',
  css: '@page { size: A5; margin: 12mm }',
});
const { pdf } = await renderPdf(document);
```

In a browser, pass `document` to `renderer.renderPdf` from the
[browser SDK](browser.md) instead. On a server, pass it to `queue.renderPdf`.
For JSX, use `await prepareTailwind(prepareReact(element, options))` before
submitting the job. Both helpers keep user code on the caller's thread.

## What prints

- The compiler sees the final `class` attributes, including class names chosen
  at render time. It adds the Tailwind base reset and utilities, maps
  `font-sans` to Inter and `font-serif` to DM Serif Display, then appends
  your `css`. Use `css` for custom selectors, `@page` and overrides.
- The preparation step adds class aliases for escaped selectors, including
  `print:hidden`, `p-3.5` and `bg-[#113f35]`. Keep its HTML and CSS together.
- Use plain utilities and `print:`. Other variants such as `md:`, `hover:`
  and `dark:` are skipped. Local Tailwind themes, plugins, files and
  `@apply` in your extra CSS are outside this helper. For an existing design
  system you can provide ordinary print CSS without enabling Tailwind.
- The engine lays out the generated rules. Inspect your actual document for
  [CSS coverage](https://docs.fullbleed.dev/css-coverage/) and font support.
  Color, spacing, the print-only rule and the entire certificate are tested
  examples. The compiler alone cannot guarantee a match to your website.
- Use trusted templates and class names. Keep external data in escaped text.
  Compilation runs before renderer timeouts, process isolation and queue
  limits. Use at most 2,048 distinct classes, 512 characters per class,
  and 4,000,000 UTF-8 bytes for HTML plus CSS before and after preparation.
  The rendering target may have tighter limits.

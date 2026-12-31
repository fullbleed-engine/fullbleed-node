# Turn a folder of HTML, CSS and images into a PDF

Use Fullbleed 0.27.0 or later on Node.js 22+. Start with the
[editable trip pass](../examples/local-files/) or a trusted HTML template
you already have. Keep the directory layout you use for a static page.

```text
pass/
  reservation.html
  art/inlet.svg
  styles/print.css
  styles/type.css
```

From inside that folder, run the following command.

```sh
npx fullbleed@0.27.0 render reservation.html --asset-root .
```

Open `reservation.pdf`. Edit the guest name in the HTML or the title size
in `styles/type.css`, then use `-o revised.pdf` for a second copy.
The example uses the bundled Inter and DM Serif Display fonts.

## Where to put styles and fonts

In `reservation.html`, link to a stylesheet relative to **the HTML file**.

```html
<link rel="stylesheet" href="styles/print.css" media="print">
<img src="art/inlet.svg" alt="A kayak on the inlet at sunset">
```

In `styles/print.css`, write paths relative to **the stylesheet**.
For example, if you have a licensed font at `pass/fonts/Heading.ttf`,
add the font rule below and assign it to your headings.

```css
@import "type.css";
@font-face {
  font-family: Heading;
  src: url("../fonts/Heading.ttf") format("truetype");
}
h1 { font-family: Heading; }
```

A nested import uses its own location. Inline `<style>` and `style="…"` use
the HTML file's location. The loader keeps document order, including repeated
imports. To add a final print override, use `--css styles/override.css`.

## Use the same template in Node.js

Install `fullbleed` and save this as `print.mjs` in the same directory.

```js
import { writeFile } from 'node:fs/promises';
import { renderFile } from 'fullbleed';

const { pdf, previews } = await renderFile('reservation.html', {
  previewDpi: 144,
  maxPages: 1,
});
await writeFile('proof.pdf', pdf);
await writeFile('proof.png', previews[0]);
```

Run `node print.mjs`. The Node API defaults to the HTML file's directory.
For a nested entry like `pages/order.html` with a shared `styles/` folder
above it, pass `{ assetRoot: '.' }` from the project directory. The entry
path, `assetRoot` and optional `cssFile` resolve from the working directory.

To add an in-memory override or pass a job to a render queue, separate
loading from rendering.

```js
import { prepareFile, renderPdf } from 'fullbleed';

const job = await prepareFile('reservation.html');
const { pdf } = await renderPdf({
  ...job,
  css: job.css + '\nh1 { color: #b64323 }',
});
```

`prepareFile` returns HTML and CSS with internal asset names, plus the
corresponding bytes in `assets` and `fonts`. A queue can take this object
directly. Both entry points accept an AbortSignal. The render deadline
starts after reading the files.

## Supported inputs

- UTF-8 HTML and CSS, local `img[src]`, stylesheet links, simple `@import`,
  and CSS `url()` paths to PNG, JPEG, SVG, TTF or OTF files.
- Use relative URLs with forward slashes. Queries and fragments are stripped
  from file lookups. Inline data URLs and CSS `url(#id)` stay in the source.
  Use a self-contained SVG. A responsive image needs a fallback `src`.
- Use `print`, `all` or no media qualifier on links, style tags and imports.
  The loader skips `screen` stylesheets, disabled links and alternate styles.
  It rejects complex media qualifiers, `<base href>`, import cycles, absolute
  paths and remote resource URLs. Ordinary hyperlinks can point to websites.
- Fullbleed applies its [print CSS support](https://docs.fullbleed.dev/css-coverage/).
  It does not run page scripts or load web pages.
- Limits per document are 256 files, 16 stylesheet levels, 4,096 references,
  4,000,000 bytes of HTML and CSS before and after expansion, and 64 MiB of
  local images and fonts combined.

## Keep file access narrow

Only load templates you trust. Use the smallest stable project folder that
contains every required file. The loader rejects paths outside that directory
and symbolic links inside it. Keep secrets, hard links and concurrent writes
out of the tree. This feature is not a sandbox for user uploads.

The CLI reads linked resources only with `--asset-root`. For stdin or explicit
`--asset` and `--font` mappings, omit that flag. For untrusted HTML, supply
approved bytes to `renderPdf` in a separately isolated application.

A missing or invalid local file raises `FullbleedError` with code `FILE_INPUT`.
Check the filename relative to the referencing stylesheet or HTML document.
The CLI exits with status 1 and preserves an existing PDF on load failure.

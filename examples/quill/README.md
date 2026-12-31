# Print Quill documents in a browser or Node.js

Start with a workshop sheet and try the same saved document in both environments.
Use Node.js 22.12 or later. Run these commands in the starter folder.

```sh
npm ci --ignore-scripts
npm run dev
```

Open the local URL. Replace **Paper planets** with **Lunar studio** and choose
**Download PDF**. Use **Save JSON** to keep the full Delta as `draft.json`.
The preview and download come from the same render. An edit invalidates both.

## Print the same draft on a server

Copy `draft.json` into this directory, then run the command below.

```sh
node print.mjs draft.json
```

Open `output/handout.pdf` and `output/page-1.png`. Run `npm run print` with no
arguments to print `workshop.json`. These commands replace outputs with the
same names. For the server path you only need `fullbleed`, `layout.js`,
`print.mjs` and a saved Delta. The script does not start a browser.

- `editor.ts` connects Quill to a browser worker and discards stale previews.
- `layout.js` supplies the print theme, page size, limit and CSS to both paths.
- `style.css` only affects the editor interface.
- `workshop.json` includes an original illustration as an embedded PNG.

For an existing editor with no preview, call this in a click handler.

```js
import { downloadQuillPdf } from 'fullbleed/quill';

await downloadQuillPdf(quill, { fileName: 'handout.pdf', paper: 'Letter' });
```

Send the result of `quill.getContents()` to a server if you want to render there.
An individual `text-change` event can omit most of the document.
See the [supported formats and image handling](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/quill.md).

## Limits and hosting

This example opens complete saved documents up to 4 MiB. It checks for
format changes before replacing the draft. Custom embeds, remote images
and unsupported formatting can stop the import. Save before leaving the page.
The sample allows 12 pages and prints US Letter. There is no upload service.

Run `npm run build` and serve `dist/` over HTTP. Keep the emitted assets, workers,
licenses and notices with the page. For deployment settings, see the
[browser guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md).

The repository's optional `verify.py` checks the built starter with Playwright
and pypdf after `npm run print`. They are only used for the browser tests.

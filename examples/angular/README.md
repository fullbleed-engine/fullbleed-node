# Print a workshop pass with Angular

One Angular template powers the pass preview and its 4 × 6 inch PDF.
Change the name and the workshop, download the pass, then search the PDF for the guest.

[Try the live editor](https://fullbleed-engine.github.io/fullbleed-node/angular/) ·
[Open the PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/v0.21.0/pass.pdf) ·
[Use the directive in your own app](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/angular.md)

## Run it

Use Node 22.22.3+, Node 24.15+ or Node 26 and a recent npm. Extract the ZIP, open
the folder with `package.json`, then run the following commands.

```sh
npm ci --ignore-scripts
npm start
```

Open [localhost:4200](http://localhost:4200/). The event is fictional. There is
no registration service, analytics or form submission. The browser downloads a
worker, the engine and fonts from this site. It creates the PDF locally.

## Adapt the design

- Edit `src/main.ts` for the sessions, PDF filename and printable illustration.
- In `src/app.html`, `#pass` selects exactly one article. Keep all controls outside
  the article. Interpolation renders guest input as text.
- `src/pass.css` styles the preview. The Angular builder also imports it as a string
  so the directive can pass the same rules to the print worker. Its `@page` rule
  sets the paper size. `src/style.css` only arranges the editor on screen.
- `public/fonts.css` loads the preview fonts relative to the deployment path.
- Replace `src/bloom.svg` with your own trusted artwork. For a design in a
  different script, supply a font covering the required characters and check
  the longest names you expect. This example uses the bundled fonts.

## Build

Run `npm run build` and serve `dist/browser/` over HTTPS or localhost. For an app
hosted below the site root, run `npm run build -- --base-href /events/` and
publish that folder at `/events/`. Keep the trailing slash. Both scripts copy
the worker, fonts, engine and notices to `public/fullbleed/` automatically.
The worker resolves that folder relative to the page's base URL.

MIT licensed. The engine, dependencies and included fonts retain their own license notices.

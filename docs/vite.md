# Add a PDF download to a Vite app

Printing one element with Vite or webpack? [Use `fullbleed/download`](download.md)
to include the assets automatically. Use the external worker below for
batch rendering or when your site disallows `blob:` workers.

A Vite application needs the rendering worker, WebAssembly and fonts on the
same origin as the page. The optional `fullbleed/vite` plugin serves them in
development and puts them in the production build with their license notices.
The browser downloads the engine and fonts when it renders.

This example uses Fullbleed 0.20.0, Vite 7 or 8, and a Node version supported
by both packages. Start with an existing Vite app. To try it in a new folder
with [Vite](https://vite.dev/guide/), use the vanilla JavaScript template.

```sh
npm create vite@latest ticket -- --template vanilla
cd ticket
npm install
npm install fullbleed
```

## 1. Add the plugin

In `vite.config.js` or `vite.config.ts`, add `fullbleed()` to the plugins you
already use. In an empty config the whole file looks like this.

```js
import { defineConfig } from 'vite';
import { fullbleed } from 'fullbleed/vite';

export default defineConfig({
  plugins: [fullbleed()],
});
```

The plugin never writes to `public/`. If you used `fullbleed-browser-assets`
before, stop running the copy command and choose a free directory. For
example, use `fullbleed({ directory: 'assets/pdf' })` and change `fullbleed/`
to `assets/pdf/` in the client code. Keep any files your site needs.

## 2. Make a ticket

Replace the vanilla template's `src/main.js` with the following code. The
template has a `<div id="app"></div>` in `index.html`. In a React or Vue
application, use the same renderer in a client-side click handler.

```js
import { createRenderer } from 'fullbleed/browser';

const renderer = createRenderer({
  assetBaseUrl: import.meta.env.BASE_URL + 'fullbleed/',
});

const button = document.createElement('button');
button.textContent = 'Download ticket';
document.querySelector('#app').append(button);

button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    const { pdf } = await renderer.renderPdf({
      html: `<p class="series">RIVER STREET / LATE SHOW</p>
             <h1>Opening<br>night</h1>
             <p>Friday 24 April &nbsp; / &nbsp; Doors at 7 pm</p>
             <p class="seat">Balcony &nbsp; · &nbsp; Seat 08</p>
             <p class="code">Entry F-1042</p>`,
      css: `@page { size: 105mm 148mm; margin: 10mm }
            body { margin: 0; color: #143d38; font: 10pt Inter }
            .series { font-size: 9pt; border-top: 6pt solid #ed623b; padding-top: 10pt }
            h1 { font: 43pt/43pt "DM Serif Display"; margin: 32pt 0 12pt }
            .seat { background: #143d38; color: white; margin-top: 32pt; padding: 12pt }
            .code { font-size: 14pt; border-top: 1pt dashed #143d38; margin-top: 16pt; padding-top: 10pt }`,
      maxPages: 1,
    });
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ticket.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    button.textContent = 'Retry download';
    console.error(error);
  } finally {
    button.disabled = false;
  }
});
```

Run `npm run dev`, click **Download ticket** and search the PDF for `F-1042`.
Run `npm run build` and `npm run preview` to try the production output.
Deploy the **whole** output directory, including `fullbleed/`.

## Paths and troubleshooting

- `import.meta.env.BASE_URL` follows the [Vite base](https://vite.dev/config/shared-options.html#base).
  A base of `/shop/` puts the worker at `/shop/fullbleed/worker.js`.
  With a relative base such as `./`, paths resolve from the page URL. For
  nested client routes use an explicit, same-origin base ending in `/`.
- For the [React download button](react.md), pass the same URL as the
  `assetBaseUrl` prop. A site deployed at `/` can use its default.
- The plugin targets client builds. Keep `fullbleed/vite` in build configuration
  and `fullbleed/browser` in browser code. Use the Node entry for server rendering.
- A worker request can return an HTML fallback with HTTP 200. If you see
  `WORKER_FAILED`, open the network panel and check that `worker.js` is JavaScript
  and `engine.wasm` is WebAssembly. Check the base, your static hosting rules
  and your worker policy. Use HTTPS or localhost.
- If a build reports a hash mismatch, restore the installed package from your
  lockfile. The plugin and [manual copy command](browser.md#copy-the-runtime-into-your-site)
  verify the same files. Neither needs an external PDF service.

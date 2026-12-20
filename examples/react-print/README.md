# Print a React component in a browser and Node.js

This project uses one ticket design in both places. The screen and print
layouts use `Ticket.jsx` and `ticket.css`. The workshop and names are fictional.

[Edit the live ticket](https://fullbleed-engine.github.io/fullbleed-node/react/) ·
[Download the project](https://fullbleed-engine.github.io/fullbleed-node/react/fullbleed-react.zip) ·
[Read the React API guide](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/react.md)

## Print a certificate with Tailwind CSS

[Edit the certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/)
or visit `/tailwind/` after starting the project below. Change the name and
palette, then download the PDF or the HTML template. To rebuild from the HTML
in a new directory, run `npx fullbleed@0.15.0 render certificate.html --tailwind`.

`Certificate.jsx` uses utility classes, an SVG seal and a print variant.
`tailwind.jsx` requests a preview with `usePdf`. `make-certificate.jsx`
calls `renderReactPdf` with `tailwind: true`. After installing dependencies,
run `npm run certificate` to create `certificate.pdf` on the server. Open
`Certificate.jsx` to set your own wording. Check long names against the
fixed page before issuing documents.

## Run locally

Use Node.js 22 or newer. From this directory run

```sh
npm install
npm start
```

Open http://127.0.0.1:5080/ and edit a guest name, session or seat.
**Preview printed page** renders a PNG from the PDF. **Download PDF**
prints the current ticket. The browser worker runs on your device.
Use sample data if you intend to share screenshots or downloads.

Stop the server with Ctrl+C. To generate the same sample ticket in Node, run

```sh
npm run pdf
```

Open `ticket.pdf`. Choose a new output name in `server.jsx` or move this
PDF before running again. Run `npm start` again after changing the source.

## Adapt the design

- **Ticket.jsx** uses regular React elements, props, a mapped list, `className`
  and inline styles. Adjust the sample data or replace the design.
- **ticket.css** sets the 6 × 3½ inch page and styles the component.
  **screen.css** only styles the web app. The app sends the ticket stylesheet
  explicitly to Fullbleed. Adjust the page and the live frame together.
- **app.jsx** attaches a ref to the printable subtree. Keep the controls
  outside the ref. The download button and preview hook use that same ref.
- **server.jsx** prints the React element without mounting the editor.
  Resolve data before passing it to the component.
- **build.mjs** builds both entry points. `npm start` copies Fullbleed’s
  renderer and bundled fonts to `public/fullbleed/` before serving the app.

This sample has fixed dimensions. Check longer names and any new fonts in
the PDF when adapting it to your own data.

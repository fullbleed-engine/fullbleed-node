# Make a PDF with SvelteKit

[Edit a program](https://fullbleed-engine.github.io/fullbleed-node/svelte/) ·
[Open the A5 PDF](https://fullbleed-engine.github.io/fullbleed-node/svelte/sample.pdf) ·
[Download the starter](https://fullbleed-engine.github.io/fullbleed-node/svelte/fullbleed-sveltekit.zip)

Build an itinerary for a fictional print fair. Pick four workshops and an ink
color, then take the PDF with you. The hosted example renders entirely in
your browser. The starter includes a second button for server downloads.

## Run it

Use Node.js 22.17 or newer. From the extracted `fullbleed-sveltekit` directory,
run the following commands and open the local URL Vite prints.

```sh
npm ci
npm run dev
```

**Download PDF** saves the bytes from the current preview. **Download via
server** posts the name, color and four selections to `/program.pdf`. Use
that endpoint when you want a server to generate a document from app data.

To check the code and serve the compiled Node app, stop the dev server and run

```sh
npm run check
npm test
npm run build
npm start
```

The production build uses `@sveltejs/adapter-node`. Keep the `fullbleed`
runtime dependency installed alongside `build/`. To call the endpoint directly,
send this example to the running app.

```sh
curl -f http://127.0.0.1:3000/program.pdf -H 'Content-Type: application/json' -d '{"name":"Ana","color":"red","picks":[1,0,1,0]}' -o program.pdf
```

## Change the document

- Edit the workshops in [program.ts](src/lib/program.ts). Choice indexes
  start at zero. This layout fits four time slots, with two choices per slot.
- Edit [Program.svelte](src/lib/Program.svelte) to change what gets printed.
  It receives one typed prop. Svelte escapes the name as text.
- Change the page size, typography and spacing in [program.css](src/lib/program.css).
  Both paths import the same file through Vite's `?raw` suffix. The editor's CSS
  stays on screen. Change the two-color illustration in [art.ts](src/lib/art.ts).
- [The page](src/routes/+page.svelte) renders a mounted component with
  `renderElement` from `fullbleed/download`. Editing cancels obsolete work.
  The download stays unavailable until the current selection renders.
- [The POST handler](src/routes/program.pdf/+server.ts) renders the same
  component with `svelte/server` and passes the markup to a bounded
  `createRenderQueue` from `fullbleed`. The handler accepts up to 2 KiB
  of JSON and returns a one-page attachment with `private, no-store`.

This starter uses bundled fonts. For other writing systems, supply a matching
font to both render calls and test your names. For a customer-facing endpoint,
add authentication, document authorization and rate limits. Keep print styles,
artwork and document templates under application control.

The starter uses the MIT license. Keep the Fullbleed third-party notices with
distributed browser assets. The running page links to the generated notices.

# Generate a PDF with npx

You need Node.js 22 or newer. From the directory where you want the sample project,
run this once with the 0.10.0 release.

```sh
npx fullbleed@0.10.0 demo
```

Open `fullbleed-demo/invoice.pdf` for the finished Northstar invoice or
`fullbleed-demo/page-1.png` for a 96 dpi preview. The example uses fictional
data and fonts included in the package. Pick a new directory with
`npx fullbleed@0.10.0 demo my-invoice` if the first one already exists.

## Try a change

Edit the customer name in `invoice.html` or the color of `.total` in `invoice.css`.
From the parent directory, render another copy.

```sh
npx fullbleed@0.10.0 render fullbleed-demo/invoice.html --css fullbleed-demo/invoice.css -o revised.pdf
```

The demo is also a runnable Node project. The [script](../examples/invoice.mjs)
passes the template and stylesheet to `renderPdf`. To regenerate the project's
PDF and page previews after an edit, run these commands from the parent directory.

```sh
cd fullbleed-demo
npm install
npm start
```

Keep the resulting lockfile. Use `npm ci` to install those versions elsewhere.
The initial npm download needs a registry connection. Rendering runs locally.
The sample script writes `invoice.pdf` and `page-N.png` in its working directory,
replacing files with the same names.

## Render an existing document

```sh
npx fullbleed@0.10.0 render letter.html
npx fullbleed@0.10.0 render letter.html --css print.css --asset logo.svg=brand.svg --font Brand.ttf -o printed.pdf
```

- The default output is `letter.pdf` beside the input. Pass `--output` or `-o`
  to choose a different PDF. Existing files require `--force`.
- Use static UTF-8 HTML. Pass a separate stylesheet with `--css`. The engine
  does not run scripts or fetch URLs. Paths on the command line are relative
  to the working directory.
- Supply images explicitly. In the second example, `<img src="assets/logo.svg">`
  uses `brand.svg`. You can repeat `--asset` and `--font`.
- Use the font's intrinsic family or declare a CSS alias with
  `@font-face { font-family: Brand; src: url("assets/Brand.ttf"); }`.
- The [Node API](https://docs.fullbleed.dev/getting-started/node/) also offers
  PNG previews, cancellation and queues. The CLI checks for missing glyphs.

## Put limits on a render

With Fullbleed 0.11.0 or later installed, run this from the parent of
`fullbleed-demo`. Use a named output to protect the last successful PDF.

```sh
npx fullbleed render fullbleed-demo/invoice.html --css fullbleed-demo/invoice.css --isolation process --max-pages 1 --timeout-ms 30000 -o checked.pdf
```

| Option | Default | Effect |
| --- | --- | --- |
| `--isolation` | `worker` | Choose `process` to render in a child. The CLI waits for the child to exit successfully before writing the result. |
| `--max-pages` | `1000` | Reject longer documents after layout. The limit does not bound memory use. |
| `--timeout-ms` | `30000` | Start the render deadline after reading the input. It includes child startup and rendering. |

Use positive whole numbers for both limits. The maximum is 4,294,967,295
pages or 2,147,483,647 milliseconds. A page limit, timeout or failed child
exit returns status 1 and prints `PAGE_LIMIT`, `TIMEOUT` or `PROCESS_FAILED`
on stderr. Invalid flags return status 2. A child process adds startup cost
and shares the user's permissions. See [process isolation](process-isolation.md).

## Pipe HTML or PDF bytes

A single dash reads HTML from stdin. Specify `-o -` for raw PDF bytes on stdout
in a binary-safe pipe. For example, in a POSIX shell, feed a template directly
into a file.

```sh
printf '%s' '<h1>Order 482</h1>' | npx fullbleed@0.10.0 render - -o order.pdf
```

Check the exit code before using the result. Errors go to stderr. Use a named
output instead of shell redirection when preserving an existing file matters.

Use `npx fullbleed@0.10.0 --help` to see the available options. Versions through
0.9.6 selected the browser asset copier when npm inferred the only executable.
If you use the browser SDK, run `npx fullbleed-browser-assets public/fullbleed`
from a project with `fullbleed` installed. The [browser instructions](browser.md)
include the hosting details. Prefer project-local installs or npx to keep the
Python `fullbleed` executable separate.

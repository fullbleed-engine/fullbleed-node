# Generate a PDF with npx

You need Node.js 22 or newer. From the directory where you want the sample project,
run this once to create an editable invoice.

```sh
npx fullbleed@0.27.0 demo
```

Open `fullbleed-demo/invoice.pdf` for the finished Northstar invoice or
`fullbleed-demo/page-1.png` for a 96 dpi preview. The example uses fictional
data and fonts included in the package. Pick a new directory with
`npx fullbleed@0.27.0 demo my-invoice` if the first one already exists.

## Print CSV and TSV

Available in Fullbleed 0.17.0. Try the [CSV editor](https://fullbleed-engine.github.io/fullbleed-node/csv/)
or save this as `orders.csv` in UTF-8.

```csv
Order,Item,Quantity,Cost
0007,"Trays, blue",12,72.00
0008,"Oak stand",5,95.00
```

```sh
npx fullbleed@0.17.0 csv orders.csv
npx fullbleed@0.17.0 csv orders.csv --column Order --column Quantity -o pick-list.pdf
```

Open `orders.pdf` for all four columns. In `pick-list.pdf` look for `0007` and `12`.
The order number keeps its leading zeros. The item names and costs stay out.
Use `--column` once per heading in the order you want to share. Match names
exactly, including case and spaces. Blank or duplicate headings, an unknown
selection and ragged rows stop the export. If a later file changes the order
of its columns, the same command still selects by name.

For a weekly report, give the table a title and choose a print layout.

```sh
npx fullbleed@0.17.0 csv orders.csv --title "Weekly dispatch" --landscape --paper Letter --theme studio --compact -o weekly.pdf
```

Use `--theme field` for green headings, `studio` for violet or `ink` for
monochrome. Add `--css print.css` to override the [table styles](tables.md).
The table repeats its headings on later pages. Wide reports split after
five columns in portrait or seven in landscape. Set `--columns-per-page`
to 2 through 8. The first selected column repeats in each new group by
default. Set `--repeat-columns 0` for no repeats or choose a count below
the group width and no larger than the selection.

### Print a pipeline

In a POSIX shell, supply the input with `-` and the destination with `-o`.
Use `-o -` for binary stdout. CLI errors go to stderr. A failed render leaves
existing output files intact. Pass `--force` to replace a previous PDF on success.

```sh
printf 'Code\tBay\n0017\tC2\n' | npx fullbleed@0.17.0 csv - --delimiter tab -o bins.pdf
```

### Use CSV in JavaScript

With `npm install fullbleed@0.17.0`, save this as `pick-list.mjs` and run
`node pick-list.mjs`. Use a fresh output path. The same `prepareCsv` call
works in a browser with `await file.text()` and the [browser renderer](browser.md).

```js
import { readFile, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { prepareCsv } from 'fullbleed/table';

const text = await readFile('orders.csv', 'utf8');
const input = prepareCsv(text, { columns: ['Order', 'Quantity'] });
const { pdf } = await renderPdf(input);
await writeFile('from-api.pdf', pdf, { flag: 'wx' });
```

`prepareCsv(text, options)` takes the [table layout options](tables.md)
with `columns` as an optional list of heading strings. Omit the list to
include every column. A supplied list must contain at least one name.
Set `delimiter` or `--delimiter` to `comma`, `semicolon` or `tab` to override
automatic detection from the first nonblank record. Quote fields containing
a separator, line break or double quote. Double a literal quote inside the
field. Formulas and HTML print as text.

Use a header and 1 to 10,000 data rows with up to 64 columns. Headings
allow 80 characters and three lines, cells 480 characters and twelve lines.
The reader checks the whole input, including unselected fields. The CLI
limits the input and CSS together to 4,000,000 UTF-8 bytes. The generated
HTML and CSS also have a 4,000,000-byte limit. Split large files into
batches if needed. Inspect the PDF before sharing, especially for unusually
long values or glyphs outside the bundled fonts.

## Use Tailwind CSS

[Make a certificate](https://fullbleed-engine.github.io/fullbleed-node/react/tailwind/)
and save the HTML template. From the download directory, choose a new PDF name.

```sh
npx fullbleed@0.15.0 render certificate.html --tailwind -o studio.pdf
```

The bundled compiler uses the rendered HTML and the built-in theme.
[Print a label or use a React component](tailwind.md).

## Convert Markdown

Use Fullbleed 0.12.0 or newer. Run the first command in a directory with
a UTF-8 `README.md`. The second produces a separate US Letter handout.

```sh
npx fullbleed@0.12.0 markdown README.md
npx fullbleed@0.12.0 markdown README.md --paper Letter --theme ink -o handout.pdf
```

The default filename replaces `.md` or `.markdown` with `.pdf` beside the input.
For piped text use `markdown - -o notes.pdf`. Use `-o -` for binary stdout.
Warnings go to stderr. An existing file requires `--force`.

Choose `--theme field` for a serif title and green rules, `--theme studio`
for condensed headings and blue accents or `--theme ink` for monochrome.
The default is field on A4. Markdown supports tables, fenced code, headings,
quotes and lists. Links print as labels and raw HTML appears as text.

### Print a local image

Given this line in `report.md`, supply an explicit mapping to the picture.
The name on the left matches the reference. The path on the right is
relative to the command's working directory.

```md
![Orders by region](charts/orders.png)
```

```sh
npx fullbleed@0.12.0 markdown report.md --asset charts/orders.png=exports/chart.png --strict-images
```

Repeat `--asset` for each PNG or JPEG. Files are never opened just because
a Markdown document mentions them. Unmapped images print as labels and
produce a warning. With `--strict-images` they stop the job before writing.

Use `--font Body.ttf` for a single TTF or OTF body font. Add `--css print.css`
to apply rules after the theme. For example, this starts each second-level
heading on a new page.

```css
h2 { break-before: page; }
```

Markdown and CSS together can use up to 4,000,000 UTF-8 bytes. The expanded
HTML and stylesheet must also fit that limit. Fonts and images together can
use 64 MiB. The CLI parses Markdown before starting the render worker or
process. The render timeout covers PDF generation, and the page cap applies
after layout. Use trusted inputs.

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

## Print HTML with linked styles and images

From inside the [trip pass example](../examples/local-files/), run

```sh
npx fullbleed@0.27.0 render reservation.html --asset-root .
```

The result is `reservation.pdf`. Choose a trusted directory containing the
HTML and its linked files. Nested CSS imports, images and fonts resolve from
the file that references them. To add a final stylesheet, pass `--css` with
a path inside the same root. [See supported inputs and limits](local-files.md).

This mode requires a file. Omit `--asset-root` for stdin or explicit `--asset`
and `--font` mappings.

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
- Without `--asset-root`, supply images explicitly. In the second example, `<img src="assets/logo.svg">`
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

Use `npx fullbleed@0.17.0 --help` to see the available options. Versions through
0.9.6 selected the browser asset copier when npm inferred the only executable.
If you use the browser SDK, run `npx fullbleed-browser-assets public/fullbleed`
from a project with `fullbleed` installed. The [browser instructions](browser.md)
include the hosting details. Prefer project-local installs or npx to keep the
Python `fullbleed` executable separate.

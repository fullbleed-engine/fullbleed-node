# JSON Resume to PDF

[Open Résumé studio](https://fullbleed-engine.github.io/fullbleed-node/resume/) · [Example PDF](https://fullbleed-engine.github.io/fullbleed-node/resume/example.pdf) · [Editable Node project](https://fullbleed-engine.github.io/fullbleed-node/resume/project.zip)

Edit the fictional example or open your own [JSON Resume](https://www.jsonresume.org/docs/guides/getting-started). Choose Atelier, Signal or Classic and an A4 or Letter sheet. Switch between fields and JSON, reorder roles and check every page in the preview. Choose **Save as → Resume JSON** to continue later. The page has no autosave.

The editor downloads the engine, app files and fonts from the same origin. It renders in a worker on the device. It has no upload, remote image lookup, tracking or account step. Keep the JSON and ZIP private. Both can contain data omitted from the PDF.

## Print from a file

Use Node.js 22 or newer in the [downloaded project](https://fullbleed-engine.github.io/fullbleed-node/resume/project.zip).

```sh
npm ci --ignore-scripts
npm run pdf
node render.mjs resume.json another.pdf
```

Edit `resume.json` and `settings.json` before the next run. Always give a fresh output path. The included `theme.mjs` exports `render(resume, options)` for HTML and `renderOptions(resume, options)` for the Fullbleed API. For example, place this code in an ES module beside `theme.mjs`.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { parse, renderOptions } from './theme.mjs';

const resume = parse(await readFile('resume.json', 'utf8'));
const options = renderOptions(resume, { theme: 'signal', paper: 'Letter' });
const { pdf } = await renderPdf({ ...options, isolation: 'process' });
await writeFile('letter.pdf', pdf, { flag: 'wx' });
```

### Input and layout

- Use a UTF-8 JSON object with `basics.name`. Form fields cover common entries. Use the JSON view for other properties. The editor checks the supported types and limits. For full validation use the [JSON Resume schema](https://github.com/jsonresume/jsonresume.org/tree/master/packages/schema).
- The template prints contact details, profiles, summary, objective, work, projects, volunteering, education, skills, certificates, awards, publications, languages, interests and references. Dates accept year, year-month or day precision. Jobs without an end date print “Present” when a start date exists.
- Values are escaped as text. URLs print as text. Photos, metadata, extensions and custom fields stay out of the layout. The editor does not translate field names or interpret Markdown. Unknown fields remain in the JSON. Inspect all exports before sharing.
- The editor limits formatted input to 128 KiB and each supported list to 160 items. The PDF command limits source files to 128 KiB. Both render up to 12 pages. Use characters supported by the bundled fonts or add appropriate font files to the Node renderer.
- Check the page breaks. Short entries use `break-inside: avoid`, with a heading inside the first group. Longer roles allow breaks between highlights. The PDF preview comes from the rendered PDF. The standalone HTML uses the viewer’s fonts and browser layout.

## Check this example

Run from the repository root with the Python requirements in `tools/browser-requirements.txt` and Chrome installed.

```sh
node --test examples/resume/theme.test.mjs
python examples/markdown/prepare.py
python examples/resume/prepare.py
python examples/resume/verify.py --browser chrome --samples
python examples/markdown/serve.py
```

Use the printed server URL with `resume/` appended. The [verification report](https://fullbleed-engine.github.io/fullbleed-node/resume/verification.json) includes PDF and raster hashes, page dimensions, title and date positions, and text checks. The tests also cover invalid input, file imports, local requests, mobile navigation, a 12-role history and byte comparisons after reinstalling the exported projects. The [workflow](../../.github/workflows/markdown-pages.yml) runs the editor in Firefox and WebKit as well.

The standalone example uses the published Fullbleed 0.18.0 browser and Node APIs. The package’s core API and distribution are unchanged. This example makes no guarantee about individual recruiting systems.

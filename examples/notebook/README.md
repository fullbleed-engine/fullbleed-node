# Convert a Jupyter notebook to PDF

[Open the converter](https://fullbleed-engine.github.io/fullbleed-node/notebook/) ·
[Read the report](https://fullbleed-engine.github.io/fullbleed-node/notebook/report.pdf) ·
[Review the code](https://fullbleed-engine.github.io/fullbleed-node/notebook/review.pdf) ·
[Download the Node project](https://fullbleed-engine.github.io/fullbleed-node/notebook/fullbleed-notebook.zip)

The same [seven-cell notebook](harbor.ipynb) prints as a one-page report for
readers or two pages with the Python code for a reviewer. Switch to **Review**,
then try cells `1,3-4` to share just the findings, chart and plotting code. Cell
numbers refer to document order starting at 1, including Markdown.

Choose **Open notebook** to print a saved Jupyter or Colab file. Processing
happens in your browser. The editor never starts a kernel, follows a Markdown
image link or sends your local file to a server. Look through the preview.
Saved outputs, Markdown and error traces can contain sensitive information
even when code inputs are hidden.

## Give a public notebook a print button

[![Print the Harbor notebook](https://fullbleed-engine.github.io/fullbleed-node/print-pdf.svg)](https://fullbleed-engine.github.io/fullbleed-node/notebook/#github=fullbleed-engine/fullbleed-official/blob/master/packages/fullbleed-notebook/examples/harbor.ipynb&mode=review&paper=A4&range=1%2C3-4)

1. Choose **Open from GitHub** and paste the public file URL. Use a commit
   permalink when you want the same cells to print as the notebook evolves.
2. Check the path. Only **Load from GitHub** requests the raw notebook from
   GitHub. The request omits credentials and rejects redirects.
3. Choose a mode, paper and optional cells. Select **Copy README badge** or
   **Copy print link**. Readers see the path and confirm before fetching.
   The link contains the public file location and view settings. Anyone can
   change these settings or read the entire public file.

## Reproduce the PDF with Node.js

Download the source ZIP under **Automate with Node.js**. It includes the
public sample, print settings, stylesheet and converter. Your notebook stays
separate. In a fresh directory with Node.js 22 or newer, extract the ZIP and run

```sh
npm ci --ignore-scripts
node render.mjs harbor.ipynb report.pdf
```

For your file, provide its path and a new PDF name. Adjust the mode, range
and paper in `settings.json`. [More about the project](starter/README.md).
Prefer Python or Jupyter's export menu? Use the separate
[Fullbleed notebook exporter](https://github.com/fullbleed-engine/fullbleed-official/tree/master/packages/fullbleed-notebook).

## Scope

This example uses Fullbleed 0.19.0 and markdown-it 15.1.0. It reads saved
nbformat 4 cells. It supports Markdown, plain raw cells, streams, tracebacks,
embedded PNG and JPEG images, and simple rectangular HTML tables up to eight
columns and 500 rows. HTML in Markdown and math print as source. Links print
as labels. Widgets, complex tables and custom rich formats need a plain text
or static image alternative. Check warnings and wide content before sharing.

The converter honors `remove-cell`, `remove-input`, `remove-output` and
`remove-outputs` tags, `transient.remove_source` and Jupyter's `source_hidden`
and `outputs_hidden` flags. **Report** hides code inputs. **Source** omits
code outputs. Markdown and ordinary raw cells can still contain code in all
modes. See [limits and local usage](starter/README.md).

## Build and check

From the repository root with Python 3.11+, Node.js 22+ and Chrome, run

```sh
npm ci --ignore-scripts
python -m pip install -r tools/browser-requirements.txt
python examples/markdown/prepare.py
python examples/notebook/prepare.py
node --test examples/markdown/github.test.mjs examples/notebook/notebook.test.mjs
python examples/notebook/verify.py --browser chrome --samples
python examples/markdown/serve.py
```

Visit [the local editor](http://127.0.0.1:8000/notebook/). Use a fresh
output directory for the Markdown build. For Firefox and WebKit, install
the matching Playwright browsers, then repeat the verification step with
`--browser firefox` and `--browser webkit` without `--samples`. The test
intercepts its public GitHub request with a fixture. It also checks
same-origin reads, text, chart colors, page sizes, selected cells, excluded
content, and the downloaded Node converter.

The fictional sample comes from the [MIT-licensed Python example](https://github.com/fullbleed-engine/fullbleed-official/blob/4f08b7bf6bd48a5c3178bfecacd90f95f28dbcae/packages/fullbleed-notebook/examples/harbor.ipynb).

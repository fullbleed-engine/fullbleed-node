# Make a PDF certificate for each row in a spreadsheet

[Open the certificate maker](https://fullbleed-engine.github.io/fullbleed-node/certificates/) · [Download a three-page example](https://fullbleed-engine.github.io/fullbleed-node/certificates/sample.pdf) · [Try the CSV](example.csv)

Paste a list of names or import a UTF-8 CSV, TSV or text file up to 256 KiB.
For a spreadsheet, check the heading setting, choose the name column and
optionally choose a reference. The editor previews the selected person.
Choose a design and paper size, edit the wording and review the names.

- **Download PDF** makes a single file in input order.
- **Individual PDFs (.zip)** numbers the files so people with identical names
  each get their own certificate.
- **Node.js project** exports the layout, drawings, package lock and selected
  fields. Keep this download private. The editor renders on your device.

Each set can have 1–100 people. A name has to fit on one line and use
characters available in the bundled font. The editor flags an unsupported
character or an overlong line before exporting. The signer is printed text.

## Run your download

Extract the project. In the directory containing `package.json`, run the
following with Node.js 22, 24 or 26.

```sh
npm ci --ignore-scripts
npm run render
npm run render -- --separate
```

Check `combined/certificates.pdf` and `individual/`. Edit `certificates.json`
to print a new set. Move the previous output directory before repeating a
command. The browser and the downloaded project share `certificate.mjs` and
`illustration.mjs`.

## Check the example from source

From the repository root, use the browser workflow's Node and Python tools,
Google Chrome and the Playwright Firefox and WebKit browsers.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m pip install -r tools/browser-requirements.txt
python -m playwright install firefox webkit
python examples/markdown/prepare.py
python examples/certificates/prepare.py
node --test examples/certificates/certificate.test.mjs
python examples/certificates/verify.py --browser chrome --samples
python examples/certificates/verify.py --browser firefox
python examples/certificates/verify.py --browser webkit
```

The build uses the pinned npm distribution and writes to
`examples/markdown/output/site/certificates/`. The checks read the downloaded
PDFs, compare the exported project with the local source, install it in a
temporary directory and compare the resulting PDF bytes with each download.
Chrome also checks all 100 pages of a full set. Evidence goes into
`examples/markdown/output/checks/`.

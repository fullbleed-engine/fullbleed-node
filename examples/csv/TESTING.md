# CSV to PDF in the browser

## Try one export test

With Chrome and Python installed, save [check_hidden_columns.py](check_hidden_columns.py) in an empty directory. In a virtual environment run

```sh
python -m pip install playwright==1.63.0
python check_hidden_columns.py
```

The script opens the [published editor](https://fullbleed-engine.github.io/fullbleed-node/csv/) and uses three synthetic CSVs. Changing a hidden cost must leave the PDF bytes and every uncompressed project file unchanged. Adding the original CSV to two in-memory copies of those ZIPs should flag `input.csv`. Changing a visible quantity must change the PDF, `report.html` and `data.json`.

The comparison rejects duplicate file names and ignores ZIP metadata. It cannot detect a fixed value that appears in both exports. The full test below also checks for literal private fields in the files and extracted PDF text.

## Test the local editor

Run from the repository root with Node.js 22 or later, Python 3.12 and Chrome installed. Use a clean virtual environment and an unused directory for the site and evidence.

```sh
python -m pip install --only-binary=:all: -r tools/browser-requirements.txt fullbleed==2.5.53
node --test examples/csv/table.test.mjs
python examples/markdown/prepare.py
python examples/photos/prepare.py
python examples/csv/prepare.py
python examples/csv/verify.py
```

The Markdown preparation step verifies the pinned packages and assembles the shared engine. All three editors use the same static site. For manual checks, run `python examples/markdown/serve.py --port 8080` and open [the CSV editor](http://127.0.0.1:8080/csv/). This server sets the JavaScript module and WebAssembly content types explicitly, including on Windows.

The verifier drives Chrome, checks for unexpected requests, downloads and inspects PDFs, and opens both sample and custom ZIPs. It compares the scripts with the checked-out sources before running them. The Node PDFs must match the originals byte for byte. Python output is checked for page dimensions and extracted text. Both scripts are also exercised with updated and ambiguous CSV exports. Screenshots, PDF renders, archives and a verification record land under `examples/markdown/output/checks/csv`.

For a deployed revision, check out its matching source and run the verifier with `--url https://fullbleed-engine.github.io/fullbleed-node/ --out examples/markdown/output/checks/public-csv`. Use only the trusted project deployment. The URL is the parent of `csv/`.

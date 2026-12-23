# Build and check the mailing label editor

Use Python 3.12 and Node.js 22. From the repository root with the dependencies in `tools/browser-requirements.txt` installed, run the following commands in a clean checkout.

```sh
python examples/markdown/prepare.py
python examples/labels/assemble.py
node --test examples/labels/labels.test.mjs
python examples/labels/verify.py --browser chrome --typst typst
python examples/markdown/serve.py
```

Open the server's `/labels/` path. The editor uses the checked npm distribution. The build prepares the JavaScript modules with the CSV parser from this checkout and glyph advances from the two distribution fonts.

The verification script accepts `--browser firefox` and `--browser webkit` after `python -m playwright install firefox webkit`. Omit `--typst` to skip the independent template. With Typst 0.15.1 installed, pass `--typst` and the path of the CLI to compare address placements. Use `--samples` together with that option to include the tested example ZIP, both sample PDFs, the alignment PDF and verification data in the local site. Supply `--url` with the deployed editor URL to test the public site. The script only submits synthetic data to the local renderer.

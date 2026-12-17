# Check the photo editor

[Open the editor](https://fullbleed-engine.github.io/fullbleed-node/photos/)
or see [START.md](START.md) for the contents of **Export project**.

Use a clean Python 3.12 environment with Chrome and Node.js 22 or later
available. Run from the repository root with a fresh output directory.

```sh
python -m pip install --only-binary=:all: -r tools/browser-requirements.txt fullbleed==2.5.53
python examples/markdown/prepare.py
python examples/photos/prepare.py
python examples/markdown/check.py
python examples/photos/verify.py
```

The first build step downloads and checks the published packages used by
both editors. The second checks the six local JPEGs against `museum.json`.
Each record links to its CC0 artwork and the source image from the
[Cleveland Museum of Art](https://www.clevelandart.org/open-access).
The example images are served alongside the editor.

To try the result, serve the site root over loopback and open
<http://127.0.0.1:8020/photos/>.

```sh
python -m http.server 8020 --bind 127.0.0.1 --directory examples/markdown/output/site
```

The browser test checks downloads, requests, orientation, out-of-order
edits, invalid input recovery, pagination, mobile layout and both exported
programs. See `examples/markdown/output/checks/photos/` for the files, page
rasters, screenshots and verification record. The test uses the same
pinned npm package as the Markdown check. Fullbleed for Python is needed
only to exercise the exported Python program.

For a second pass, use fresh paths for `--out` on each check. The photo
test also accepts `--url https://fullbleed-engine.github.io/fullbleed-node/`
to check the deployed site against the local asset inventory.

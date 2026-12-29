# Build JavaScript changes with the published engine

Changes to the authoring API, types, browser client or other JavaScript surfaces
can reuse the engine from a verified release. The default CI path does this and
still runs the complete installed-package and browser matrices.

```bash
npm ci --ignore-scripts
npm ci --prefix angular --ignore-scripts
python tools/prepare-engine-baseline.py --native-evidence
npm run build:reuse -- --baseline-dir target/published-engine-baseline/baseline --tarball target/published-engine-baseline/fullbleed-0.9.5.tgz
npm test
npm run check:types
npm run verify:native -- --native-baseline target/published-engine-baseline/native-evidence --summary
npm run verify:pack
```

Use Node 22.12+ or 24 and Python 3.11+. A Git checkout containing the pinned source commit
is required; a shallow checkout can fetch that commit or its history first.
The preparer downloads public release assets and compares their checksums with
`tools/engine-baseline.json`. The npm integrity value must identify the same tarball.
The build checks every pinned Rust input against both the checkout and the exact
published Git commit, and verifies the bundled fonts and engine bytes. A changed
engine input, dependency lockfile, adapter version or font stops reuse.

`dist/build.json` records `engineProvenance` and the Rust `adapterVersion` separately
from `packageVersion`. In 0.9.6, the npm package is 0.9.6, the unchanged Rust adapter
is 0.9.5, and the Fullbleed engine is 2.5.51. No Rust compiler runs on this path.

The native comparison uses checksum-verified Linux outputs retained with 0.9.5.
It requires every current fixture to have identical inputs, renders fresh Wasm
PDFs and previews, and compares their bytes. Its report labels the native output
as `published-native-reference`; this is not a fresh native execution. Release
verification requires that provenance to agree with the actual npm tarball.
Independent PDF readers and the full Node/OS and browser checks still run on
the current package. Fixture coverage is not a claim of general PDF conformance.

When changing Rust or its dependencies, use the existing `npm run build` and
`npm run verify:native` workflow with Rust 1.97.0 and the `wasm32-wasip1` target.
The manual CI input `rebuild_engine: true` explicitly selects that path. It must
retain new native evidence and pass the same release gates. Do not modify a pin
merely to bypass a mismatch. Refresh pins only from independently verified public
release artifacts and their exact source commit.

The reuse path keeps downloads under `target/published-engine-baseline` and
rendered evidence under `output`. It avoids copying font programs into each
native-reference fixture. After retaining release evidence, these generated
directories and `node_modules` can be regenerated from the committed inputs.

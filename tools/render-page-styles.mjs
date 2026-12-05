// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { pageStyleDocument } from '../test/page-styles.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  'package-root': { type: 'string' }, 'baseline-root': { type: 'string' }, out: { type: 'string' },
} });
let packageRoot = values['package-root'], packed;
if (!packageRoot) {
  packed = JSON.parse(await readFile(join(root, 'output/pack-verification/verification.json'), 'utf8'));
  assert(packed.ok, 'Verify the installed tarball before rendering page styles');
  packageRoot = join(root, 'output/pack-verification', packed.installDirectory, 'node_modules/fullbleed');
}
packageRoot = resolve(packageRoot);
const baselineRoot = values['baseline-root'] && resolve(values['baseline-root']);
const out = resolve(values.out ?? join(root, 'output/page-styles'));
const ui = await import(pathToFileURL(join(packageRoot, 'src/ui.js')).href);
const engine = await import(pathToFileURL(join(packageRoot, 'src/index.js')).href);
const baselineUi = baselineRoot ? await import(pathToFileURL(join(baselineRoot, 'src/ui.js')).href) : ui;
const baselineEngine = baselineRoot ? await import(pathToFileURL(join(baselineRoot, 'src/index.js')).href) : engine;
const source = await readFile(join(root, 'test/fixtures/page-styles.json'));
const fixtures = JSON.parse(source).cases;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const build = JSON.parse(await readFile(join(packageRoot, 'dist/build.json'), 'utf8'));
assert.equal(hash(await readFile(join(packageRoot, 'dist/engine.wasm'))), build.files['dist/engine.wasm'].sha256);
const records = [];
await mkdir(out, { recursive: true });
for (const fixture of fixtures) {
  const doc = pageStyleDocument(fixture, ui);
  const control = pageStyleDocument(fixture, baselineUi, true);
  const html = doc.toHtml(), css = doc.toCss(fixture.overrides);
  assert.equal(html, control.toHtml(), fixture.name + ' HTML');
  assert.equal(css, control.toCss(fixture.overrides), fixture.name + ' CSS');
  const options = { defaultStyles: false, previewDpi: 96, styles: fixture.overrides };
  const result = await doc.renderPdf(engine.renderPdf, options);
  const reference = await control.renderPdf(baselineEngine.renderPdf, options);
  assert.equal(result.pages, fixture.pages, fixture.name + ' page count');
  assert.equal(result.missingGlyphs, 0);
  assert.equal(result.pdf.equals(reference.pdf), true, fixture.name + ' explicit @page PDF');
  assert.deepEqual(result.previews, reference.previews, fixture.name + ' explicit @page previews');
  const styled = doc.toHtml({ includeStyles: true, styles: fixture.overrides });
  const fromHtml = await engine.renderPdf({ html: styled, css: '', defaultStyles: false, previewDpi: 96 });
  assert.equal(result.pdf.equals(fromHtml.pdf), true, fixture.name + ' styled HTML PDF');
  assert.deepEqual(result.previews, fromHtml.previews, fixture.name + ' styled HTML previews');
  const directory = join(out, fixture.name);
  await mkdir(directory, { recursive: true });
  for (const [name, bytes] of Object.entries({ 'document.pdf': result.pdf, 'input.html': html,
    'style.css': css, 'styled.html': styled, 'unstyled.html': doc.toHtml({ includeStyles: false }) })) {
    await writeFile(join(directory, name), bytes);
  }
  for (let i = 0; i < result.previews.length; i++) await writeFile(join(directory, `page-${i+1}.png`), result.previews[i]);
  records.push({ name: fixture.name, pages: result.pages, engineVersion: result.engineVersion,
    pdfSha256: hash(result.pdf), previewSha256: result.previews.map(hash),
    explicitPageRulePdfAndPreviewsEqual: true, styledHtmlPdfAndPreviewsEqual: true });
  console.log(JSON.stringify({ case: fixture.name, pages: result.pages }));
}
const pkg = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
await writeFile(join(out, 'render-verification.json'), JSON.stringify({ ok: true,
  packageVersion: pkg.version, engineVersion: engine.engineVersion, sourceSha256: hash(source),
  platform: process.platform, nodeVersion: process.versions.node,
  wasmSha256: build.files['dist/engine.wasm'].sha256,
  installedTarballSha256: packed?.tarballSha256 ?? null,
  baselinePackageVersion: baselineRoot ? JSON.parse(await readFile(join(baselineRoot, 'package.json'), 'utf8')).version : null,
  cases: records, nativeBuildsRun: false }, null, 2) + '\n');

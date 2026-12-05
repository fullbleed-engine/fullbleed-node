// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadNativeBaseline } from './engine-reuse.mjs';
import { renderPdf, renderPdfBatch } from 'fullbleed';
import { batchFixtures } from '../test/batch-fixtures.mjs';
import { gradientFixtures } from '../test/gradients.mjs';
import { inlineFixtures } from '../test/inline-wrapping.mjs';
import { standardFontFixtures } from '../test/standard-fonts.mjs';
import { loadEngineRegressionFixtures } from '../test/engine-regressions.mjs';
import { hiddenTextFixtures } from '../test/hidden-text.mjs';
import { enginePaintFixtures } from '../test/engine-paint.mjs';
import { textDecorationsFixtures } from '../test/text-decorations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const engine = join(root, 'engine');
const { values } = parseArgs({ options: { 'native-baseline': { type: 'string' }, out: { type: 'string' }, summary: { type: 'boolean' } } });
const output = resolve(values.out ?? join(root, 'output/native-verification'));
const manifest = JSON.parse(await readFile(join(root, 'dist/build.json'), 'utf8'));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
assert(!manifest.engineProvenance || values['native-baseline'],
  'This build reuses a published engine. Supply --native-baseline; do not start a native rebuild.');
const baseline = values['native-baseline'] && await loadNativeBaseline(root, values['native-baseline'], manifest, pkg);
let executable;
if (!baseline) {
  const build = spawnSync('cargo', ['build', '--release', '--locked'], { cwd: engine, stdio: 'inherit' });
  assert.equal(build.status, 0);
  executable = join(engine, 'target/release', process.platform === 'win32' ? 'fullbleed-node-adapter.exe' : 'fullbleed-node-adapter');
}
await mkdir(output, { recursive: true });
const hash = data => createHash('sha256').update(data).digest('hex');
const records = [];
const fixtures = [];
fixtures.push(...gradientFixtures);
fixtures.push(...inlineFixtures);
fixtures.push(...standardFontFixtures);
fixtures.push(...await loadEngineRegressionFixtures());
fixtures.push(...hiddenTextFixtures);
fixtures.push(...enginePaintFixtures);
fixtures.push(...textDecorationsFixtures.map(({ name, html, css }) => ({
  name: 'text-decorations-' + name, html, css, pages: 1, defaultStyles: false, previewDpi: 144,
})));
for (const [name, pages] of [['invoice', 1], ['report', 3]]) {
  fixtures.push({ name, pages, html: await readFile(join(root, 'examples', name + '.html'), 'utf8'), css: await readFile(join(root, 'examples', name + '.css'), 'utf8') });
}
fixtures.push({ name: 'custom-font', pages: 1, html: '<h1>Integral: ⨌</h1>', css: "body {font-family:Inter,'Noto Sans Math'}", fonts: [await readFile(join(root, 'test/fonts/NotoSansMath-Regular.ttf'))] });
fixtures.push({ name: 'asset', pages: 1, html: '<h1>Brand asset</h1><img src="assets/brand/logo.svg">', css: '', assets: { 'brand/logo.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="#175c52"/></svg>') } });
for (const fixture of batchFixtures) fixtures.push({ name: fixture.name, pages: fixture.pages, ...fixture.options,
  recordPages: fixture.recordPages, expectedMissingGlyphs: fixture.missingGlyphs, missingRows: fixture.missingRows,
  fonts: await Promise.all((fixture.fontFiles ?? []).map(name => readFile(join(root, 'test/fonts', name)))) });
if (baseline) assert.deepEqual(fixtures.map(row => row.name).sort(), [...baseline.records.keys()].sort(),
  'The published native evidence must cover every current native comparison fixture');
for (const fixture of fixtures) {
  const directory = await mkdtemp(join(output, fixture.name + '-'));
  const names = manifest.fonts.map(n => 'fonts/' + n);
  if (!baseline) {
    await mkdir(join(directory, 'fonts'));
    for (const name of manifest.fonts) await copyFile(join(root, 'assets/fonts', name), join(directory, 'fonts', name));
  }
  for (let i = 0; i < (fixture.fonts?.length ?? 0); i++) {
    const name = `fonts/custom-${i}.ttf`;
    if (!baseline) await writeFile(join(directory, name), fixture.fonts[i]);
    names.push(name);
  }
  for (const [name, bytes] of Object.entries(baseline ? {} : fixture.assets ?? {})) {
    const target = join(directory, 'assets', name);
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, bytes);
  }
  await writeFile(join(directory, 'input.html'), fixture.html);
  await writeFile(join(directory, 'style.css'), (fixture.defaultStyles === false ? '' : 'body { font-family: Inter; }\n') + fixture.css);
  const batch = fixture.records !== undefined;
  if (batch) await writeFile(join(directory, 'records.json'), JSON.stringify(fixture.records));
  const dpi = fixture.previewDpi ?? 96;
  if (baseline) {
    const reference = baseline.records.get(fixture.name);
    assert.equal(reference.pages, fixture.pages);
    const retained = join(baseline.directory, reference.directory);
    for (const name of ['input.html', 'style.css', ...(batch ? ['records.json'] : [])]) {
      assert.deepEqual(await readFile(join(directory, name)), await readFile(join(retained, name)),
        `${fixture.name} ${name} differs from the published native input`);
    }
    for (const name of ['document.pdf', 'result.json', ...reference.previewsSha256.map((_, i) => `preview-${i+1}.png`)]) {
      await copyFile(join(retained, name), join(directory, name));
    }
  } else {
    const native = spawnSync(executable, ['1000', String(dpi), fixture.allowMissingGlyphs ? 'allow' : 'reject', ...names,
      ...(batch ? ['--batch-' + (fixture.layout ?? 'reflow')] : [])], { cwd: directory, encoding: 'utf8', timeout: 60000 });
    assert.equal(native.status, 0, native.stderr);
  }
  const options = { html: fixture.html, css: fixture.css, previewDpi: dpi, fonts: fixture.fonts, assets: fixture.assets,
    ...(batch ? { records: fixture.records, layout: fixture.layout, allowMissingGlyphs: fixture.allowMissingGlyphs ?? false } : {}),
    ...(fixture.defaultStyles === undefined ? {} : { defaultStyles: fixture.defaultStyles }) };
  const wasi = await (batch ? renderPdfBatch : renderPdf)(options);
  assert.equal(wasi.pages, fixture.pages);
  assert.equal(wasi.missingGlyphs, fixture.expectedMissingGlyphs ?? 0);
  const nativeReport = JSON.parse(await readFile(join(directory, 'result.json'), 'utf8'));
  assert.equal(nativeReport.pages, wasi.pages);
  assert.equal(nativeReport.missingGlyphs, wasi.missingGlyphs);
  if (batch) {
    assert.deepEqual(nativeReport.records, wasi.records);
    assert.deepEqual(wasi.records.map(row => row.pageCount), fixture.recordPages);
    assert.deepEqual(wasi.records.map(row => row.missingGlyphs.map(({ codepoint, count }) => ({ codepoint, count }))), fixture.missingRows);
  }
  const pdf = await readFile(join(directory, 'document.pdf'));
  assert.equal(hash(wasi.pdf), hash(pdf), fixture.name + ' PDF');
  await writeFile(join(directory, 'wasi.pdf'), wasi.pdf);
  const previews = [];
  const wasiPreviews = [];
  const previewComparisonRequired = true;
  for (let i = 0; i < wasi.previews.length; i++) {
    const png = await readFile(join(directory, `preview-${i + 1}.png`));
    await writeFile(join(directory, `wasi-preview-${i + 1}.png`), wasi.previews[i]);
    if (previewComparisonRequired) assert.equal(hash(wasi.previews[i]), hash(png), `${fixture.name} preview ${i + 1}`);
    previews.push(hash(png));
    wasiPreviews.push(hash(wasi.previews[i]));
  }
  const previewsEqual = JSON.stringify(previews) === JSON.stringify(wasiPreviews);
  records.push({ name: fixture.name, pages: wasi.pages, pdfSha256: hash(pdf), previewsSha256: previews,
    ...(baseline ? { nativeEvidenceSource: 'published:' + baseline.source.packageVersion } : {}),
    ...(batch ? { batch: true, missingGlyphs: wasi.missingGlyphs, recordReports: wasi.records, nativeWasiReportsEqual: true } : {}),
    wasiPreviewsSha256: wasiPreviews, directory: directory.slice(output.length + 1), nativeWasiPdfEqual: true,
    nativeWasiPreviewsEqual: previewsEqual, nativeWasiEqual: previewsEqual, previewComparisonRequired,
    previewScope: 'Exact finalized preview bytes, including bundled Standard 14 substitutes' });
}
const report = { ok: true, engine: manifest.engineVersion, node: process.version, platform: process.platform,
  wasmSha256: manifest.files['dist/engine.wasm'].sha256, fixtures: records,
  nativeSource: baseline ? baseline.source : { kind: 'executed-native', platform: process.platform },
  scope: baseline ? 'Current WASI output compared with checksum-pinned published native PDFs and previews for every retained fixture. No native rebuild or execution; no general platform or standards certification.'
    : 'Exact PDF and finalized preview bytes for all retained fixtures. No general platform or standards certification.' };
await writeFile(join(output, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(values.summary ? { ok: true, fixtures: records.length, nativeSource: report.nativeSource } : report));

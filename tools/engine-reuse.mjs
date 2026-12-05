// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile, lstat, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, relative } from 'node:path';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const engineProvenance = pin => ({ schema: 'fullbleed.reused-engine.v1', sourceCommit: pin.sourceCommit,
  packageVersion: pin.packageVersion, packageSha256: pin.tarballSha256,
  buildManifestSha256: pin.buildManifestSha256, wasmSha256: pin.wasmSha256, engineInputs: pin.engineInputs });

export async function verifyEngineProvenance(root, manifest, pkg) {
  if (!manifest.engineProvenance) return null;
  const pin = JSON.parse(await readFile(join(root, 'tools/engine-baseline.json'), 'utf8'));
  assert.deepEqual(manifest.engineProvenance, engineProvenance(pin), 'Engine provenance differs from the pinned public release');
  assert.equal(manifest.adapterVersion, pin.adapterVersion);
  assert.equal(pkg.fullbleed.adapterVersion ?? pkg.version, pin.adapterVersion);
  assert.equal(pkg.fullbleed.engineVersion, pin.engineVersion);
  assert.equal(manifest.engineVersion, pin.engineVersion);
  assert.equal(manifest.files['dist/engine.wasm'].sha256, pin.wasmSha256);
  assert.equal(hash(await readFile(join(root, 'dist/engine.wasm'))), pin.wasmSha256, 'Reused engine bytes changed');
  for (const [name, expected] of Object.entries(pin.engineInputs)) {
    assert.equal(hash(await readFile(join(root, name))), expected, `Reused engine source changed: ${name}`);
  }
  return pin;
}

export async function loadNativeBaseline(root, directory, manifest, pkg) {
  const pin = await verifyEngineProvenance(root, manifest, pkg);
  assert(pin, 'Published native evidence requires the matching reused-engine build');
  directory = resolve(directory);
  assert.equal(await realpath(directory), directory, 'Native evidence directory must not be redirected');
  const bytes = await readFile(join(directory, 'manifest.json'));
  assert.equal(hash(bytes), pin.nativeEvidenceManifestSha256, 'Native evidence index checksum differs');
  const index = JSON.parse(bytes);
  assert.equal(index.schema, 'fullbleed.native-baseline.v1');
  assert.equal(index.packageVersion, pin.packageVersion);
  assert.equal(index.sourceCommit, pin.sourceCommit);
  assert.equal(index.archiveSha256, pin.verificationArchiveSha256);
  assert.equal(index.engineVersion, manifest.engineVersion);
  assert.equal(index.wasmSha256, pin.wasmSha256);
  assert.equal(index.nativeReportSha256, pin.nativeVerificationSha256);
  for (const [name, expected] of Object.entries(index.files)) {
    const path = resolve(directory, name);
    assert(name && !name.includes('\\') && !name.includes(':') && !name.startsWith('/')
      && name.split('/').every(part => part && part!=='.' && part!=='..'), 'Unsafe native evidence path');
    assert(path!==directory && !relative(directory, path).startsWith('..'));
    assert.equal(await realpath(path), path, `Native evidence must not follow links: ${name}`);
    const info = await lstat(path);
    assert(info.isFile() && !info.isSymbolicLink(), `Native evidence must be a regular file: ${name}`);
    const data = await readFile(path);
    assert.equal(data.length, expected.bytes, `Native evidence length differs: ${name}`);
    assert.equal(hash(data), expected.sha256, `Native evidence checksum differs: ${name}`);
  }
  const raw = await readFile(join(directory, 'verification.json'));
  assert.equal(hash(raw), pin.nativeVerificationSha256);
  const report = JSON.parse(raw);
  assert(report.ok && report.platform==='linux' && report.engine===pin.engineVersion && report.wasmSha256===pin.wasmSha256);
  const records = new Map(report.fixtures.map(row => [row.name, row]));
  assert.equal(records.size, report.fixtures.length);
  return { directory, records, source: { kind: 'published-native-reference',
    packageVersion: pin.packageVersion, sourceCommit: pin.sourceCommit, platform: report.platform,
    archiveSha256: pin.verificationArchiveSha256, manifestSha256: pin.nativeEvidenceManifestSha256,
    nativeReportSha256: pin.nativeVerificationSha256, wasmSha256: pin.wasmSha256 } };
}

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPublishedEngine } from '../tools/build-from-package.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const pin = JSON.parse(await readFile(new URL('../tools/engine-baseline.json', import.meta.url), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const parent = resolve(repo, 'output');
await mkdir(parent, { recursive: true });

async function withFixture(run) {
  const root = await mkdtemp(join(parent, 'engine-reuse-test-'));
  const baseline = join(root, 'baseline'), tarball = join(root, 'baseline.tgz');
  const save = async (name, data) => { await mkdir(dirname(join(root, name)), { recursive: true }); await writeFile(join(root, name), data); };
  try {
    const pinned = { ...pin };
    for (const name of Object.keys(pin.engineInputs)) await save(name,
      execFileSync('git', ['show', `${pin.sourceCommit}:${name}`], { cwd: repo, maxBuffer: 4*1024*1024 }));
    const entries = { 'dist/engine.wasm': Buffer.from('test payload'), 'assets/fonts/test.ttf': Buffer.from('test font') };
    const files = {};
    for (const [name, data] of Object.entries(entries)) {
      await save('baseline/'+name, data);
      files[name] = { bytes: data.length, sha256: hash(data) };
      if (name.startsWith('assets/')) await save(name, data);
    }
    const manifest = { packageVersion: pin.packageVersion, engineVersion: pin.engineVersion,
      engineFeatures: ['svg_raster'], target: 'wasm32-wasip1', memoryMaximumBytes: 536870912, files };
    const manifestBytes = JSON.stringify(manifest);
    pinned.buildManifestSha256 = hash(manifestBytes);
    pinned.wasmSha256 = files['dist/engine.wasm'].sha256;
    pinned.tarballSha256 = hash('test tarball');
    await save('baseline/dist/build.json', manifestBytes);
    await save('baseline.tgz', 'test tarball');
    await save('tools/engine-baseline.json', JSON.stringify(pinned));
    await save('package.json', JSON.stringify({ version: pin.packageVersion, fullbleed: { engineVersion: pin.engineVersion } }));
    await run({ root, baseline, tarball, save, pinned });
  } finally {
    assert.equal(dirname(root), parent);
    assert.equal(await realpath(root), root);
    await rm(root, { recursive: true });
  }
}

test('published-engine reuse validates source against the exact Git commit', async () => withFixture(async fixture => {
  const result = await verifyPublishedEngine(fixture.root, fixture.baseline, fixture.tarball);
  assert.equal(result.pin.sourceCommit, pin.sourceCommit);
  assert.equal(result.baseline.engineVersion, pin.engineVersion);
}));

for (const [name, change, expected] of [
  ['tarball bytes', f => f.save('baseline.tgz', 'changed download'), /Published package checksum differs/],
  ['build manifest', f => f.save('baseline/dist/build.json', '{}'), /Published build manifest checksum differs/],
  ['Wasm bytes', f => f.save('baseline/dist/engine.wasm', 'wrong binary'), /Published file (length|checksum) differs/],
  ['Rust source', f => f.save('engine/src/main.rs', 'changed source'), /Engine input changed/],
  ['extra build input', f => f.save('engine/build.rs', 'unexpected build script'), /Engine input file set changed/],
  ['font bytes', f => f.save('assets/fonts/test.ttf', 'different font'), /Bundled font changed/],
  ['engine version', f => f.save('package.json', JSON.stringify({ version: pin.packageVersion, fullbleed: { engineVersion: '0.0.0' } })), /Engine version changed/],
  ['adapter version', f => f.save('package.json', JSON.stringify({ version: '99.0.0', fullbleed: { engineVersion: pin.engineVersion } })), /Rust adapter version changed/],
  ['forged source pin', async f => {
    await f.save('engine/src/main.rs', 'forged source');
    await f.save('tools/engine-baseline.json', JSON.stringify({ ...f.pinned,
      engineInputs: { ...f.pinned.engineInputs, 'engine/src/main.rs': hash('forged source') } }));
  }, /Pinned engine checksum differs from published source/],
]) test(`published-engine reuse rejects changed ${name}`, async () => withFixture(async fixture => {
  await change(fixture);
  await assert.rejects(verifyPublishedEngine(fixture.root, fixture.baseline, fixture.tarball), expected);
}));

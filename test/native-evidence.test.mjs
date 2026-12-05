// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, realpath, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineProvenance, loadNativeBaseline } from '../tools/engine-reuse.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const parent = resolve(repo, 'output');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(parent, { recursive: true });

async function withFixture(check) {
  const root = await mkdtemp(join(parent, 'native-evidence-test-'));
  const save = async (name, bytes) => { const path=join(root,name); await mkdir(dirname(path), {recursive:true}); await writeFile(path,bytes); };
  try {
    const pin = { schema:'fullbleed.engine-baseline.v1', packageVersion:'0.9.5', adapterVersion:'0.9.5',
      engineVersion:'2.5.51', sourceCommit:'a'.repeat(40), tarballSha256:hash('tarball'),
      buildManifestSha256:hash('build'), verificationArchiveSha256:hash('archive'),
      wasmSha256:hash('wasm'), engineInputs:{'engine/src/main.rs':hash('source')} };
    const pkg = {version:'0.9.6', fullbleed:{engineVersion:pin.engineVersion, adapterVersion:pin.adapterVersion}};
    const report = {ok:true, platform:'linux', engine:pin.engineVersion, wasmSha256:pin.wasmSha256,
      fixtures:[{name:'example',directory:'example',pages:1,pdfSha256:hash('pdf'),previewsSha256:[]}]};
    const nativeBytes = JSON.stringify(report);
    pin.nativeVerificationSha256=hash(nativeBytes);
    const files={'verification.json':nativeBytes,'example/document.pdf':'pdf'};
    const index={schema:'fullbleed.native-baseline.v1',packageVersion:pin.packageVersion,
      sourceCommit:pin.sourceCommit,archiveSha256:pin.verificationArchiveSha256,
      engineVersion:pin.engineVersion,wasmSha256:pin.wasmSha256,nativeReportSha256:pin.nativeVerificationSha256,
      files:Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,{bytes:Buffer.byteLength(bytes),sha256:hash(bytes)}]))};
    const indexBytes=JSON.stringify(index);
    pin.nativeEvidenceManifestSha256=hash(indexBytes);
    await save('tools/engine-baseline.json',JSON.stringify(pin));
    await save('dist/engine.wasm','wasm');
    await save('engine/src/main.rs','source');
    await save('native/manifest.json',indexBytes);
    for(const [name,bytes] of Object.entries(files)) await save('native/'+name,bytes);
    const manifest={engineProvenance:engineProvenance(pin),adapterVersion:pin.adapterVersion,
      engineVersion:pin.engineVersion,files:{'dist/engine.wasm':{sha256:pin.wasmSha256}}};
    await check({root,pin,pkg,manifest,save,index,report});
  } finally {
    assert.equal(dirname(root),parent);
    assert.equal(await realpath(root),root);
    await rm(root,{recursive:true});
  }
}

test('published native evidence is bound to its engine, source and all retained file bytes',()=>withFixture(async f=>{
  const baseline=await loadNativeBaseline(f.root,join(f.root,'native'),f.manifest,f.pkg);
  assert.equal(baseline.records.size,1);
  assert.equal(baseline.source.kind,'published-native-reference');
  assert.equal(baseline.source.nativeReportSha256,f.pin.nativeVerificationSha256);
}));

for(const [name,change,error] of [
  ['unidentified engine',f=>{delete f.manifest.engineProvenance;},/matching reused-engine/],
  ['false provenance',f=>{f.manifest.engineProvenance.packageVersion='0.0.0';},/provenance differs/],
  ['changed Wasm',f=>f.save('dist/engine.wasm','tampered'),/engine bytes changed/],
  ['changed engine source',f=>f.save('engine/src/main.rs','tampered'),/engine source changed/],
  ['changed index',f=>f.save('native/manifest.json','{}'),/index checksum differs/],
  ['changed PDF',f=>f.save('native/example/document.pdf','bad'),/checksum differs/],
  ['truncated PDF',f=>f.save('native/example/document.pdf',''),/length differs/],
  ['another report',async f=>{
    const raw=JSON.stringify({...f.report,platform:'win32'});
    f.index.files['verification.json']={bytes:Buffer.byteLength(raw),sha256:hash(raw)};
    const index=JSON.stringify(f.index);
    f.pin.nativeEvidenceManifestSha256=hash(index);
    await f.save('tools/engine-baseline.json',JSON.stringify(f.pin));
    await f.save('native/manifest.json',index);
    await f.save('native/verification.json',raw);
  },/Expected values to be strictly equal/],
  ['path escape',async f=>{
    f.index.files['../escape.pdf']={bytes:3,sha256:hash('pdf')};
    const bytes=JSON.stringify(f.index); f.pin.nativeEvidenceManifestSha256=hash(bytes);
    await f.save('tools/engine-baseline.json',JSON.stringify(f.pin));
    await f.save('native/manifest.json',bytes);
  },/Unsafe native evidence path/],
]) test(`published native evidence rejects ${name}`,()=>withFixture(async f=>{
  await change(f); await assert.rejects(loadNativeBaseline(f.root,join(f.root,'native'),f.manifest,f.pkg),error);
}));

test('reused-engine verification refuses an implicit native rebuild',async()=>{
  const manifest=JSON.parse(await readFile(join(repo,'dist/build.json'),'utf8'));
  if(!manifest.engineProvenance) return;
  const result=spawnSync(process.execPath,['tools/verify-native.mjs'],{cwd:repo,
    env:{...Object.fromEntries(Object.entries(process.env).filter(([name])=>name.toLowerCase()!=='path')),PATH:''},encoding:'utf8',timeout:15000});
  assert.equal(result.error,undefined);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Supply --native-baseline; do not start a native rebuild/);
  assert.doesNotMatch(result.stderr,/spawn.*cargo|Cargo build/);
});

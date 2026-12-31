// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, copyFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { checkProcess } from './pack-process.mjs';
import { checkInstalledCli } from './check-installed-cli.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'output/pack-verification');
await mkdir(output, { recursive: true });
const cache = await mkdtemp(join(output, 'fresh npm cache '));
assert(process.env.npm_execpath, 'Run this check with npm run verify:pack');
function npm(args, cwd) {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, env: { ...process.env, npm_config_cache: cache }, encoding: 'utf8', timeout: 120000 });
  checkProcess('npm ' + args[0], result, result.stdout);
  return result.stdout;
}
const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 2 && args[0] === '--package-dir'), 'Use --package-dir DIRECTORY or no arguments.');
const packageDirectory = args.length ? resolve(args[1]) : output;
const packed = args.length ? JSON.parse(await readFile(join(packageDirectory, 'package-info.json'), 'utf8'))
  : JSON.parse(npm(['pack', '--json', '--pack-destination', output], root))[0];
if (!args.length) await writeFile(join(output, 'package-info.json'), JSON.stringify(packed, null, 2) + '\n');
const names = packed.files.map(f => f.path);
for (const name of ['src/ui.js', 'src/ui.cjs', 'src/ui.d.ts', 'dist/ui.js', 'dist/ui.d.cts',
  'src/jsx-runtime.js', 'src/jsx-runtime.cjs', 'src/jsx-runtime.d.ts', 'dist/jsx-runtime.js', 'dist/jsx-runtime.d.cts'])
  assert(names.includes(name), 'Missing component authoring export: ' + name);
for (const name of ['src/browser-assets.cjs', 'src/vite.js', 'src/vite.d.ts'])
  assert(names.includes(name), 'The Vite plugin must ship in the tarball: ' + name);
for (const name of ['src/file-input.cjs', 'dist/file-parser.cjs', 'dist/FILE_PARSER_NOTICES.txt'])
  assert(names.includes(name), 'Missing local file support or license notice: ' + name);
assert(names.includes('src/render-queue.cjs'), 'The Node render queue must ship in the tarball.');
for (const name of ['dist/download.js', 'dist/download-dev.js', 'dist/download-notices.txt', 'src/download.d.ts', 'src/download.js'])
  assert(names.includes(name), 'Missing download entry point or assets: ' + name);
for (const name of ['dist/angular.js', 'dist/angular.d.ts', 'src/element-job.js', 'src/element-job.d.ts'])
  assert(names.includes(name), 'Missing Angular entry point or shared helper: ' + name);
for (const name of ['src/react.js', 'src/react.d.ts', 'src/element.js', 'src/react-server.cjs',
  'src/react-server.js', 'src/react-server.d.ts', 'dist/react-server.d.cts'])
  assert(names.includes(name), 'Missing React entry point: ' + name);
for (const name of ['src/quill.js', 'src/quill.d.ts', 'src/editor.js', 'dist/quill.js', 'dist/quill.cjs',
  'dist/quill.d.cts', 'src/tiptap.js', 'src/tiptap.d.ts', 'dist/tiptap.js', 'dist/tiptap.cjs', 'dist/tiptap.d.cts'])
  assert(names.includes(name), 'Missing Tiptap entry point: ' + name);
for (const name of ['src/table.cjs', 'src/table.js', 'src/csv-reader.mjs', 'src/table.d.ts', 'dist/table.js', 'dist/table.cjs', 'dist/table.d.cts'])
  assert(names.includes(name), 'Missing table entry point: ' + name);
for (const name of ['src/batch-report.cjs', 'src/batch.d.ts', 'dist/batch.d.cts'])
  assert(names.includes(name), 'The batch API must ship in the tarball: ' + name);
for (const name of ['dist/cloudflare.js', 'src/cloudflare.d.ts'])
  assert(names.includes(name), 'The Workers entry must ship in the tarball: ' + name);
for (const required of ['dist/engine.wasm', 'dist/build.json', 'dist/index.d.cts', 'dist/THIRD_PARTY_NOTICES.txt', 'dist/button.js', 'dist/browser/client.js', 'dist/browser/worker.js', 'dist/browser/asset-manifest.json', 'src/index.js', 'src/index.cjs', 'src/index.d.ts', 'src/browser.d.ts', 'src/engine-runner.js', 'src/render-input.cjs', 'src/copy-browser-assets.cjs', 'src/worker.js', 'src/process-worker.cjs', 'LICENSE', 'README.md', 'package.json']) assert(names.includes(required), required);
for (const family of ['Liberation', 'NotoSans', 'NotoSansMath', 'NotoSansSymbols', 'NotoSansSymbols2']) {
  const required = `dist/preview-font-notices/LICENSE-${family}.txt`;
  assert(names.includes(required), 'Packed preview font notice is missing: ' + required);
}
for (const name of ['src/markdown.d.ts', 'dist/markdown.js', 'dist/markdown.cjs', 'dist/markdown-math.mjs', 'dist/markdown.d.cts', 'dist/MARKDOWN_NOTICES.txt']) {
  assert(names.includes(name), 'Missing Markdown export or notice: ' + name);
}
for (const name of ['src/tailwind.d.ts', 'dist/tailwind.js', 'dist/tailwind.cjs', 'dist/tailwind.d.cts', 'dist/TAILWIND_NOTICES.txt']) {
  assert(names.includes(name), 'Missing Tailwind export or notice: ' + name);
}
const demoFiles = ['examples/invoice.html', 'examples/invoice.css', 'examples/invoice.mjs'];
for (const name of ['src/cli.cjs', ...demoFiles]) assert(names.includes(name), 'Missing CLI file: ' + name);
assert(names.every(n => demoFiles.includes(n) || /^(?:dist\/|src\/|assets\/fonts\/|LICENSE$|README\.md$|package\.json$)/.test(n)), names);
assert(!names.some(n => /(?:\.env|node_modules|target|test\/|engine\/)/.test(n)), names);
const tarball = join(packageDirectory, packed.filename);
assert.equal('sha512-' + createHash('sha512').update(await readFile(tarball)).digest('base64'), packed.integrity);
const first = await mkdtemp(join(output, 'fresh consumer with spaces '));
await writeFile(join(first, 'package.json'), JSON.stringify({ name: 'fullbleed-install-check', version: '0.0.0', private: true, type: 'module' }));
npm(['install', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund', tarball], first);
const install = await mkdtemp(join(output, 'offline consumer with spaces '));
for (const name of ['package.json', 'package-lock.json']) await copyFile(join(first, name), join(install, name));
npm(['ci', '--offline', '--ignore-scripts', '--omit=dev', '--no-audit', '--no-fund'], install);
const tree = JSON.parse(npm(['ls', '--all', '--json'], install));
assert.deepEqual(Object.keys(tree.dependencies), ['fullbleed']);
// npm ls may report optional peers as empty entries. The clean consumer
// lockfile must still have only the package and its one runtime dependency.
const consumerLock = JSON.parse(await readFile(join(install, 'package-lock.json'), 'utf8'));
assert.deepEqual(Object.keys(consumerLock.packages).sort(),
  ['', 'node_modules/@bjorn3/browser_wasi_shim', 'node_modules/fullbleed']);
const { '@angular/core': angular, react, 'react-dom': reactDom, vite, ...requiredDependencies } = tree.dependencies.fullbleed.dependencies;
for (const peer of [angular, react, reactDom, vite]) if (peer !== undefined) assert.deepEqual(peer, {});
assert.deepEqual(Object.keys(requiredDependencies), ['@bjorn3/browser_wasi_shim']);
assert(!tree.dependencies.fullbleed.dependencies['@bjorn3/browser_wasi_shim'].dependencies);
for (const name of names) assert.deepEqual(await readFile(join(install, 'node_modules/fullbleed', name)), await readFile(join(root, name)), name + ': installed bytes differ from verified source/build');
const cliSmoke = await checkInstalledCli(install, cache, packed);
const script = `
import assert from 'node:assert/strict';
import { renderPdf, FullbleedError, engineVersion } from 'fullbleed';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const input = {html:'<h1>Installed package</h1><p>Invoice NS-1042</p>', previewDpi:96};
const activeWorkers = new Set();
let createdWorkers = 0;
process.on('worker', worker => {
  createdWorkers++;
  activeWorkers.add(worker);
  worker.once('exit', () => activeWorkers.delete(worker));
});
// Exercise a cold cancellation before engine compilation has completed.
await assert.rejects(renderPdf({...input,timeoutMs:1}), e => e instanceof FullbleedError && e.code==='TIMEOUT');
const result=await renderPdf(input);
assert.equal(activeWorkers.size,0,'The installed rendering worker must exit before success.');
assert.equal(result.pages,1); assert.equal(result.missingGlyphs,0);
assert.equal(result.pdf.subarray(0,5).toString(),'%PDF-');
const cjs=createRequire(import.meta.url)('fullbleed');
assert.equal(hash((await cjs.renderPdf(input)).pdf),hash(result.pdf));
assert.equal(activeWorkers.size,0,'The CommonJS worker must also exit before success.');
assert(createdWorkers>=2,'Observe actual rendering workers.');
const queue = cjs.createRenderQueue({concurrency:1,maxQueue:0});
assert.equal(hash((await queue.renderPdf(input)).pdf),hash(result.pdf));
await queue.close();
assert.equal(queue.closed,true); assert.equal(activeWorkers.size,0);
await writeFile('installed.pdf',result.pdf);
await writeFile('installed.png',result.previews[0]);
console.log(JSON.stringify({ok:true,engine:engineVersion,pdf:hash(result.pdf),png:hash(result.previews[0]),cjs:true,cjsQueue:true,coldTimeoutRecovered:true,settledWorkersReleased:true}));
`;
await writeFile(join(install, 'smoke.mjs'), script);
const env = { ...process.env, PATH: dirname(process.execPath) };
const run = spawnSync(process.execPath, ['smoke.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 60000 });
checkProcess('smoke.mjs', run);
const smoke = JSON.parse(run.stdout);

await copyFile(join(root, 'tools/check-installed-table.mjs'), join(install, 'check-table.mjs'));
const tableRun = spawnSync(process.execPath, ['check-table.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 90000 });
checkProcess('check-table.mjs', tableRun);
const table = JSON.parse(tableRun.stdout);
const tableDir = join(output, 'table');
await mkdir(tableDir, { recursive: true });
for (const file of ['table.pdf', ...table.previews.map((_, i) => 'table-' + (i + 1) + '.png')]) {
  await copyFile(join(install, file), join(tableDir, file));
}

await copyFile(join(root, 'tools/check-installed-tiptap.mjs'), join(install, 'check-tiptap.mjs'));
const editorRun = spawnSync(process.execPath, ['check-tiptap.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 90000 });
checkProcess('check-tiptap.mjs', editorRun);
const tiptap = JSON.parse(editorRun.stdout);
const editorDir = join(output, 'tiptap');
await mkdir(editorDir, { recursive: true });
for (const file of ['editor.pdf', 'editor-1.png', 'editor-2.png']) {
  await copyFile(join(install, file), join(editorDir, file));
}

await copyFile(join(root, 'tools/check-installed-quill.mjs'), join(install, 'check-quill.mjs'));
const quillRun = spawnSync(process.execPath, ['check-quill.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 90000 });
checkProcess('check-quill.mjs', quillRun);
const quill = JSON.parse(quillRun.stdout);
const quillDir = join(output, 'quill');
await mkdir(quillDir, { recursive: true });
for (const file of ['quill.pdf', 'quill-1.png', 'quill-2.png']) {
  await copyFile(join(install, file), join(quillDir, file));
}

await cp(join(root, 'examples/local-files'), join(install, 'trip pass'), {
  recursive: true, filter: path => !/\.(?:pdf|png)$/i.test(path),
});
await copyFile(join(root, 'tools/check-installed-file.mjs'), join(install, 'check-file.mjs'));
const fileRun = spawnSync(process.execPath, ['check-file.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 90000 });
checkProcess('check-file.mjs', fileRun);
const localFile = JSON.parse(fileRun.stdout);
const fileDir = join(output, 'local-file');
await mkdir(fileDir, { recursive: true });
for (const file of ['reservation.pdf', 'reservation.png']) {
  await copyFile(join(install, 'trip pass', file), join(fileDir, file));
}

// Exercise both module formats and the real CLI from the offline install.
const tailwindScript = `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderPdf } from 'fullbleed';
import { prepareTailwind } from 'fullbleed/tailwind';
const input = { html: '<style>@page{size:220pt 120pt;margin:0}</style><p class="text-[18px] p-2 bg-[#c3d665]">Fern</p><p class="print:hidden">Screen</p>' };
const prepared = await prepareTailwind(input);
assert.deepEqual(await createRequire(import.meta.url)('fullbleed/tailwind').prepareTailwind(input), prepared);
const result = await renderPdf(prepared);
assert.equal(result.pages, 1);
assert(!result.pdf.equals((await renderPdf(input)).pdf));
console.log(JSON.stringify({ html: input.html, pdf: result.pdf.toString('base64') }));
`;
const styled = spawnSync(process.execPath, ['--input-type=module', '--eval', tailwindScript],
  { cwd: install, env, encoding: 'utf8', timeout: 60000 });
checkProcess('Tailwind template', styled);
const template = JSON.parse(styled.stdout);
const printed = spawnSync(process.execPath, ['node_modules/fullbleed/src/cli.cjs', 'render', '-', '--tailwind', '-o', '-'],
  { cwd: install, env, input: template.html, timeout: 60000 });
checkProcess('Tailwind CLI', printed);
assert.deepEqual(printed.stdout, Buffer.from(template.pdf, 'base64'));
const tailwindSha256 = createHash('sha256').update(printed.stdout).digest('hex');
const processScript = `
import assert from 'node:assert/strict';
import { renderPdf, FullbleedError } from 'fullbleed';
import { createRequire } from 'node:module';
import { ChildProcess } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const expected = ${JSON.stringify(smoke)};
// A fresh consumer must keep Wasm and render workers out of the caller process.
for (const name of ['compile','compileStreaming','instantiate','instantiateStreaming']) {
  WebAssembly[name] = () => { throw new Error('The parent must not load WebAssembly.'); };
}
process.on('worker', () => { throw new Error('The parent must not create render workers.'); });
// Child startup must not replay application preloads, flags, or inline scripts.
await writeFile('must-not-run.cjs', "throw new Error('Application preload was replayed');");
process.env.NODE_OPTIONS = '--require=./must-not-run.cjs';
process.execArgv.push('--require', './must-not-run.cjs');
const children = [];
const active = new Set();
let interruptNext = false;
const originalSpawn = ChildProcess.prototype.spawn;
ChildProcess.prototype.spawn = function(options) {
  children.push(this); active.add(this);
  this.once('exit', () => active.delete(this));
  this.once('close', () => active.delete(this));
  const result = originalSpawn.call(this, options);
  if (interruptNext) { interruptNext = false; this.once('spawn', () => this.kill('SIGKILL')); }
  return result;
};
const stopped = () => {
  assert.equal(active.size, 0);
  assert(children.every(child => !child.connected));
};
const input = {html:'<h1>Installed package</h1><p>Invoice NS-1042</p>', previewDpi:96, isolation:'process'};
const result = await renderPdf(input); stopped();
assert.equal(hash(result.pdf), expected.pdf); assert.equal(hash(result.previews[0]), expected.png);
const cjs = createRequire(import.meta.url)('fullbleed');
assert.equal(hash((await cjs.renderPdf(input)).pdf), expected.pdf); stopped();
interruptNext = true;
await assert.rejects(renderPdf(input), error => error instanceof FullbleedError && error.code === 'PROCESS_FAILED');
stopped();
assert.equal(hash((await renderPdf(input)).pdf), expected.pdf); stopped();
assert.equal(children.length, 4);
await writeFile('process-installed.pdf', result.pdf);
await writeFile('process-installed.png', result.previews[0]);
console.log(JSON.stringify({ok:true,parentWasmForbidden:true,parentWorkersForbidden:true,
  applicationPreloadsExcluded:true,cjs:true,forcedTerminationRecovered:true,settledProcessesReleased:true,
  children:children.length,pdf:hash(result.pdf),png:hash(result.previews[0])}));
`;
await writeFile(join(install, 'process-smoke.mjs'), processScript);
const processRun = spawnSync(process.execPath, ['process-smoke.mjs'], { cwd: install, env, encoding: 'utf8', timeout: 60000 });
checkProcess('process-smoke.mjs', processRun);
const processSmoke = JSON.parse(processRun.stdout);
// Exercise queue admission, cancellation, deadlines, shutdown, snapshots and
// process-failure recovery through this isolated tarball installation.
const queueFiles = ['render-queue.test.mjs', 'table-queue.test.mjs'];
for (const name of [...queueFiles, 'batch-fixtures.mjs'])
  await copyFile(join(root, 'test', name), join(install, name));
const queueOutput = join(root, 'output/queue-verification');
const queueRun = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...queueFiles], {
  cwd: install, env: { ...env, FULLBLEED_QUEUE_EVIDENCE: queueOutput }, encoding: 'utf8', timeout: 60000,
});
await writeFile(join(output, 'queue-tests.log'), queueRun.stdout + queueRun.stderr);
checkProcess('render queue', queueRun, queueRun.stdout);
const queueTests = Number(queueRun.stdout.match(/^# tests (\d+)$/m)?.[1]);
const queuePassed = Number(queueRun.stdout.match(/^# pass (\d+)$/m)?.[1]);
assert(queueTests >= 20 && queueTests === queuePassed, 'All queue lifecycle checks must pass.');
const queueSmoke = { ...JSON.parse(await readFile(join(queueOutput, 'burst.json'), 'utf8')),
  tests: queueTests, passed: queuePassed };
// Repeat the installed startup/cancel/recovery path that previously left a
// Windows worker alive after cancellation during dynamic module evaluation.
const startupRun = spawnSync(process.execPath, [join(root, 'tools/check-startup-cancellation.mjs'), install, queueOutput], {
  cwd: install, env, encoding: 'utf8', timeout: 120000,
});
await writeFile(join(output, 'startup-cancellation.log'), startupRun.stdout + startupRun.stderr);
checkProcess('startup cancellation', startupRun, startupRun.stdout);
const startupCancellation = JSON.parse(await readFile(join(queueOutput, 'startup-cancellation.json'), 'utf8'));
assert(startupCancellation.ok && startupCancellation.cycles.length === 64 && startupCancellation.remainingWorkers === 0);
queueSmoke.startupCancellation = startupCancellation;
await mkdir(join(install, 'fonts/family'), { recursive: true });
await copyFile(join(root, 'test/named-fonts.test.mjs'), join(install, 'named-fonts.test.mjs'));
for (const name of ['LibreCaslonText[wght].ttf', 'OFL.txt'])
  await copyFile(join(root, 'test/fonts/family', name), join(install, 'fonts/family', name));
await copyFile(join(root, 'test/fonts/NotoSansMath-Regular.ttf'), join(install, 'fonts/NotoSansMath-Regular.ttf'));
await mkdir(join(install, 'fixtures'), { recursive: true });
for (const name of ['process-driver.cjs', 'worker-shutdown.cjs'])
  await copyFile(join(root, 'test/fixtures', name), join(install, 'fixtures', name));
for (const name of ['batch-input.test.mjs', 'render-batch.test.mjs', 'process-isolation.test.mjs'])
  await copyFile(join(root, 'test', name), join(install, name));
const batchOutput = join(root, 'output/batch-verification');
const batchRun = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'batch-input.test.mjs', 'render-batch.test.mjs', 'process-isolation.test.mjs'], {
  cwd: install, env: { ...env, FULLBLEED_BATCH_EVIDENCE: join(batchOutput, 'runtime') }, encoding: 'utf8', timeout: 120000,
});
await writeFile(join(output, 'batch-tests.log'), batchRun.stdout + batchRun.stderr);
checkProcess('batch tests', batchRun, batchRun.stdout);
const batchTests = Number(batchRun.stdout.match(/^# tests (\d+)$/m)?.[1]);
assert(batchTests >= 28 && batchTests === Number(batchRun.stdout.match(/^# pass (\d+)$/m)?.[1]));
await copyFile(join(root, 'tools/check-installed-batches.mjs'), join(install, 'check-batches.mjs'));
const installedBatches = spawnSync(process.execPath, ['check-batches.mjs', batchOutput], { cwd: install, env, encoding: 'utf8', timeout: 120000 });
await writeFile(join(output, 'installed-batches.log'), installedBatches.stdout + installedBatches.stderr);
checkProcess('check-batches.mjs', installedBatches, installedBatches.stdout);
const batchSmoke = { ...JSON.parse(await readFile(join(batchOutput, 'verification.json'), 'utf8')), tests: batchTests };
assert(batchSmoke.ok && batchSmoke.fixtures.length === 7 && batchSmoke.readmeExamples.length === 2);
const namedFontOutput = join(output, 'named-fonts');
const namedFontRun = spawnSync(process.execPath, ['--test', 'named-fonts.test.mjs'], {
  cwd: install, env: { ...env, FULLBLEED_NAMED_FONT_EVIDENCE: namedFontOutput }, encoding: 'utf8', timeout: 60000,
});
await writeFile(join(output, 'named-fonts-tests.log'), namedFontRun.stdout + namedFontRun.stderr);
checkProcess('named fonts', namedFontRun, namedFontRun.stdout);
const namedFonts = JSON.parse(await readFile(join(namedFontOutput, 'verification.json'), 'utf8'));
assert(namedFonts.ok && namedFonts.records.length === 4);
await mkdir(join(install, 'fixtures'), { recursive: true });
await copyFile(join(root, 'test/default-styles.test.mjs'), join(install, 'default-styles.test.mjs'));
await copyFile(join(root, 'test/fixtures/default-styles.json'), join(install, 'fixtures/default-styles.json'));
const styleOutput = join(root, 'output/default-styles');
const styleRun = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'default-styles.test.mjs'], {
  cwd: install, env: { ...env, FULLBLEED_STYLE_EVIDENCE: styleOutput }, encoding: 'utf8', timeout: 120000,
});
await writeFile(join(output, 'default-styles-tests.log'), styleRun.stdout + styleRun.stderr);
checkProcess('default styles', styleRun, styleRun.stdout);
const styleSmoke = JSON.parse(await readFile(join(styleOutput, 'verification.json'), 'utf8'));
assert(styleSmoke.ok && styleSmoke.records.length === 48, 'All original-style and compatibility fixtures must pass.');
await mkdir(join(install, 'components'), { recursive: true });
for (const name of ['document.mjs', 'styles.mjs', 'data.json'])
  await copyFile(join(root, 'examples/components', name), join(install, 'components', name));
await copyFile(join(root, 'test/component-cases.mjs'), join(install, 'components/cases.mjs'));
await build({ entryPoints: [join(root, 'examples/components/invoice.tsx')], outfile: join(install, 'components/invoice-tsx.mjs'),
  bundle: true, packages: 'external', platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'silent' });
await copyFile(join(root, 'tools/check-installed-components.mjs'), join(install, 'check-components.mjs'));
await copyFile(join(root, 'tools/html-export-fixtures.mjs'), join(install, 'html-export-fixtures.mjs'));
const componentOutput = join(root, 'output/component-verification');
const componentRun = spawnSync(process.execPath, ['check-components.mjs', componentOutput], { cwd: install, env, encoding: 'utf8', timeout: 120000 });
await writeFile(join(output, 'component-tests.log'), componentRun.stdout + componentRun.stderr);
checkProcess('components', componentRun, componentRun.stdout);
const componentSmoke = JSON.parse(await readFile(join(componentOutput, 'verification.json'), 'utf8'));
componentSmoke.tarballSha256 = createHash('sha256').update(await readFile(tarball)).digest('hex');
await writeFile(join(componentOutput, 'verification.json'), JSON.stringify(componentSmoke, null, 2) + '\n');
const inline = spawnSync(process.execPath, ['--stack-trace-limit=10', '--input-type=module', '--eval', "import {renderPdf} from 'fullbleed'; for(const isolation of ['worker','process']) console.log((await renderPdf({html:'Inline module works',isolation})).pages)"], { cwd: install, env, encoding: 'utf8', timeout: 60000 });
checkProcess('inline module', inline);
assert.equal(inline.stdout.trim().replaceAll('\r', ''), '1\n1');
const report = { ok: true, node: process.version, platform: process.platform, package: packed.filename,
  tarballSha256: createHash('sha256').update(await readFile(tarball)).digest('hex'), files: names,
  freshCacheInstall: true, offlineInstallFromGeneratedLock: true, runtimePath: 'Node executable directory only', installDirectory: install.slice(output.length + 1),
  inlineModule: true, tailwindSha256, table, tiptap, quill, localFile, smoke, processSmoke, queueSmoke, styleSmoke, componentSmoke, namedFonts, batchSmoke, cliSmoke };
await writeFile(join(output, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));

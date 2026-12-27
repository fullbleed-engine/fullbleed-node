// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createServer } from 'vite';
import { fullbleed } from 'fullbleed/vite';

async function fixture(t, options, base = '/shop/') {
  const root = await mkdtemp(join(tmpdir(), 'fullbleed-vite-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'index.html'), '<main>Ticket</main>');
  return { configFile: false, root, base, logLevel: 'silent', plugins: [fullbleed(options)] };
}

test('Vite serves the package runtime under the app base and emits the same bytes for production', async t => {
  const config = await fixture(t);
  const server = await createServer({ ...config, server: { host: '127.0.0.1', port: 0 } });
  try {
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/shop/fullbleed/`;
    const response = await fetch(base + 'worker.js?v=probe');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    await response.arrayBuffer();
    assert.equal((await fetch(base + 'missing.js')).status, 404);
    assert.equal((await fetch(base + 'fonts%2fInter-Variable.ttf')).status, 404);
    const head = await fetch(base + 'engine.wasm', { method: 'HEAD' });
    assert.equal(head.headers.get('content-type'), 'application/wasm');
    assert.equal((await head.arrayBuffer()).byteLength, 0);

    await build(config);
    const output = join(config.root, 'dist', 'fullbleed');
    const bytes = await readFile(join(output, 'build.json'));
    assert.deepEqual(Buffer.from(await (await fetch(base + 'build.json')).arrayBuffer()), bytes);
    const { files } = JSON.parse(bytes);
    for (const name of ['worker.js', 'client.js', 'engine.wasm', 'fonts/Inter-Variable.ttf',
      'LICENSE.txt', 'THIRD_PARTY_NOTICES.txt', 'preview-font-notices/LICENSE-Liberation.txt']) {
      assert(files[name], name);
    }
    for (const [name, entry] of Object.entries(files)) {
      const data = await readFile(join(output, name));
      assert.equal(data.length, entry.bytes, name);
      assert.equal(createHash('sha256').update(data).digest('hex'), entry.sha256, name);
      const dev = await fetch(base + name);
      assert.equal(dev.status, 200, name);
      assert.deepEqual(Buffer.from(await dev.arrayBuffer()), data, name);
    }
    assert(!(await readdir(config.root)).includes('public'));
  } finally {
    await server.close();
  }
});

test('relative base and custom runtime directory work without publicDir', async t => {
  const config = await fixture(t, { directory: 'assets/pdf' }, './');
  await build({ ...config, publicDir: false });
  assert((await readFile(join(config.root, 'dist/assets/pdf/engine.wasm'))).length > 0);
});

test('SSR builds omit client assets', async t => {
  const config = await fixture(t);
  await writeFile(join(config.root, 'server.js'), 'export const answer = 42;');
  await build({ ...config, build: { ssr: join(config.root, 'server.js') } });
  assert(!(await readdir(join(config.root, 'dist'))).includes('fullbleed'));
});

test('invalid directories and existing public files are rejected', async t => {
  for (const directory of ['', '/', 'a/', 'a//b', '.', '..', '../root', 'C:\\etc', 'a%20b', 1]) {
    assert.throws(() => fullbleed({ directory }), /relative/);
  }
  assert.throws(() => fullbleed({ path: '/' }), /directory option/);
  const config = await fixture(t);
  const folder = join(config.root, 'public', 'fullbleed');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'worker.js'), 'existing');
  await assert.rejects(build(config), /already exists under publicDir/);
  assert.equal(await readFile(join(folder, 'worker.js'), 'utf8'), 'existing');
});

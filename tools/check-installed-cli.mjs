// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Exercise npm's real bin selection and generated Windows shims in the isolated
// offline consumer. Its parent node_modules also supplies the demo's dependency.
export async function checkInstalledCli(install, cache, packed) {
  function exec(args, cwd = install) {
    const p = spawnSync(process.execPath, [process.env.npm_execpath, ...args], {
      cwd, timeout: 60000, encoding: 'utf8',
      env: { ...process.env, npm_config_cache: cache, npm_config_offline: 'true' },
    });
    assert.equal(p.status, 0, p.error?.message || p.stderr || p.stdout);
    return p.stdout;
  }
  const run = (...args) => exec(['exec', '--offline', '--', 'fullbleed', ...args]);
  assert.match(run('--version'), new RegExp('^fullbleed ' + packed.version.replaceAll('.', '\\.') + ' '));
  assert.match(exec(['exec', '--offline', '--', 'fullbleed-browser-assets', '--help']), /Copies the browser client/);
  // Check the first-run commands as shipped. Supply arguments directly to
  // the offline installation, without invoking a shell or fetching a tag.
  const readme = await readFile(join(install, 'node_modules/fullbleed/README.md'), 'utf8');
  function example(args) {
    assert(readme.split(/\r?\n/).includes('npx fullbleed ' + args.join(' ')),
      'Missing CLI example in the installed README: ' + args.join(' '));
    run(...args);
  }
  const demo = join(install, 'fullbleed-demo');
  example(['demo']);
  const get = name => readFile(join(demo, name));
  const manifest = JSON.parse(await get('package.json'));
  assert.deepEqual(manifest.dependencies, { fullbleed: packed.version });
  const pdf = await get('invoice.pdf'), png = await get('page-1.png');
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const render = ['render', 'fullbleed-demo/invoice.html', '--css', 'fullbleed-demo/invoice.css'];
  example([...render, '-o', 'revised.pdf']);
  assert.deepEqual(await readFile(join(install, 'revised.pdf')), pdf);
  run(...render, '-o', 'from CLI.pdf');
  assert.deepEqual(await readFile(join(install, 'from CLI.pdf')), pdf);
  example([...render, '--isolation', 'process', '--max-pages', '1', '--timeout-ms', '30000', '-o', 'checked.pdf']);
  const checked = await readFile(join(install, 'checked.pdf'));
  assert.deepEqual(checked, pdf);
  exec(['start', '--offline'], demo);
  assert.deepEqual(await get('invoice.pdf'), pdf);
  assert.deepEqual(await get('page-1.png'), png);
  return { version: packed.version, demoPdf: hash(pdf), demoPng: hash(png), isolatedPdf: hash(checked),
    renderMatches: true, projectMatches: true, browserAssets: true };
}

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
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
  // Use the same source in the documented commands, ESM snippet and CommonJS.
  const source = '# Field notebook\n\nSpring series\n\n| Site | Visits |\n| --- | ---: |\n| East pier | 12 |\n';
  await writeFile(join(install, 'README.md'), source, { flag: 'wx' });
  example(['markdown', 'README.md']);
  example(['markdown', 'README.md', '--theme', 'ink', '--paper', 'Letter', '-o', 'handout.pdf']);
  const marker = readme.split('### Use Markdown in JavaScript')[1];
  const snippet = marker.split('```js\n')[1].split('\n```')[0];
  await writeFile(join(install, 'handout.mjs'), snippet, { flag: 'wx' });
  const api = spawnSync(process.execPath, ['handout.mjs'], { cwd: install, encoding: 'utf8', timeout: 60000 });
  assert.equal(api.status, 0, api.error?.message || api.stderr);
  const common = spawnSync(process.execPath, ['--input-type=commonjs', '-e', `
    const { prepareMarkdown } = require('fullbleed/markdown');
    const { renderPdf } = require('fullbleed');
    const fs = require('node:fs');
    const { document, skippedImages } = prepareMarkdown(fs.readFileSync('README.md', 'utf8'));
    if (skippedImages) throw new Error('Unexpected skipped image');
    renderPdf(document).then(({ pdf }) => fs.writeFileSync('common.pdf', pdf));
  `], { cwd: install, encoding: 'utf8', timeout: 60000 });
  assert.equal(common.status, 0, common.error?.message || common.stderr);
  const markdown = await Promise.all(['README.pdf', 'handout.pdf', 'notes.pdf', 'common.pdf'].map(async name => {
    const bytes = await readFile(join(install, name));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    return hash(bytes);
  }));
  assert.equal(markdown[0], markdown[3]);
  assert.equal(new Set(markdown).size, 3, 'Field, ink and studio must produce distinct output.');
  // Exercise both README snippets from a clean, offline install. The published
  // module must have its own converter even without development dependencies.
  const equations = readme.split('### Print TeX in Markdown\n')[1];
  const lesson = equations.split('```md\n')[1].split('```')[0];
  await writeFile(join(install, 'physics.md'), lesson, { flag: 'wx' });
  await writeFile(join(install, 'physics.mjs'), equations.split('```js\n')[1].split('\n```')[0], { flag: 'wx' });
  example(['markdown', 'physics.md', '--math']);
  run('markdown', 'physics.md', '-o', 'plain.pdf');
  const physics = spawnSync(process.execPath, ['physics.mjs'], { cwd: install, encoding: 'utf8', timeout: 60000 });
  assert.equal(physics.status, 0, physics.error?.message || physics.stderr);
  const math = await Promise.all(['physics.pdf', 'worksheet.pdf', 'plain.pdf'].map(async name => {
    const bytes = await readFile(join(install, name));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    return hash(bytes);
  }));
  assert.equal(math[0], math[1], 'CLI and API must match for the same equations.');
  assert.notEqual(math[0], math[2], 'Omitting --math must keep the source.');
  // The second example selects by heading. Changing the delimiter, order and
  // hidden values must preserve the PDF. Changing a visible value must not.
  const orders = 'Order,Item,Quantity,Cost\n0007,"Trays, blue",12,72.00\n0008,"Oak stand",5,95.00\n';
  await writeFile(join(install, 'orders.csv'), orders, { flag: 'wx' });
  example(['csv', 'orders.csv']);
  const selection = ['--column', 'Order', '--column', 'Quantity'];
  example(['csv', 'orders.csv', ...selection, '-o', 'pick-list.pdf']);
  const tsv = 'Cost\tQuantity\tItem\tOrder\nPRIVATE\t12\tOther\t0007\nPRIVATE\t5\tOther\t0008\n';
  await writeFile(join(install, 'reordered.tsv'), tsv, { flag: 'wx' });
  await writeFile(join(install, 'updated.tsv'), tsv.replace('\t12\t', '\t13\t'), { flag: 'wx' });
  run('csv', 'reordered.tsv', ...selection, '--isolation', 'process');
  run('csv', 'updated.tsv', ...selection);
  const csv = await Promise.all(['orders', 'pick-list', 'reordered', 'updated'].map(async name => {
    const bytes = await readFile(join(install, name + '.pdf'));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    return hash(bytes);
  }));
  assert.equal(csv[1], csv[2]);
  assert.equal(new Set(csv).size, 3);
  return { version: packed.version, markdown, math, csv, demoPdf: hash(pdf), demoPng: hash(png), isolatedPdf: hash(checked),
    renderMatches: true, projectMatches: true, browserAssets: true };
}

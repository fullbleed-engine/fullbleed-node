// SPDX-License-Identifier: MIT
'use strict';
const { writeFileSync, mkdirSync } = require('node:fs');
const { join, resolve } = require('node:path');
const assert = require('node:assert/strict');
const { example, run } = require('./harness.cjs');

const ext = resolve(process.argv[2] || 'dist/fullbleed');
const dir = resolve(process.argv[3] || 'output/samples');
const { FullbleedPdf } = require(join(ext, 'FullbleedPdf.node.js'));
const engine = require.resolve('fullbleed', { paths: [ext] });
assert.ok(engine.startsWith(join(ext, 'node_modules', 'fullbleed') + require('node:path').sep));
const { version, engineVersion } = require(engine);
assert.equal(version, '0.25.0');
assert.equal(engineVersion, '2.5.51');
const sample = example.invoice.invoice;
const cases = {
  ...example,
  many: { format: 'invoice', invoice: { ...sample, items: Array.from({ length: 100 }, (_, i) =>
    ({ description: 'Notebook ' + (1000 + i), quantity: 3, unitPrice: '0.10' })) } },
  escaped: { format: 'invoice', invoice: { ...sample, customer: 'West <b> & Co.', items: [
    { description: 'Research & <field> tools', quantity: 3, unitPrice: '0.10' },
  ] } },
  max: { format: 'invoice', invoice: { ...sample, seller: 'W'.repeat(36), number: 'W'.repeat(24),
    customer: 'W'.repeat(44), items: [
      { description: 'W'.repeat(100), quantity: 10, unitPrice: '999999.99' },
      { description: 'Balance', quantity: 1, unitPrice: '0.09' },
    ] } },
};

async function test() {
  mkdirSync(dir, { recursive: true });
  const argumentsList = Object.values(cases);
  const results = await run(FullbleedPdf, [...argumentsList, example.invoice]);
  const bytes = i => Buffer.from(results[i].binary.data.data, 'base64');
  assert.deepEqual(bytes(0), bytes(argumentsList.length));
  Object.keys(cases).forEach((name, i) => {
    writeFileSync(join(dir, name + '.pdf'), bytes(i));
    console.log(name, bytes(i).length);
  });
}
test().catch(error => { console.error(error); process.exitCode = 1; });

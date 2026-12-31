// SPDX-License-Identifier: MIT
// Runs inside a disposable, disconnected n8n container. All work stays under /tmp.
'use strict';
const { readFileSync, writeFileSync } = require('node:fs');
const { randomBytes, createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const run = (...args) => execFileSync('n8n', args, {
  encoding: 'utf8', timeout: 150000, maxBuffer: 10 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'inherit'],
});
const version = process.argv[2];
assert.ok(run('--version').trim().endsWith(version), 'Unexpected n8n version');
console.error('Testing n8n', version);

const ids = () => randomBytes(10).toString('hex');
const records = [];
for (const name of ['invoice', 'html', 'markdown', 'edited', 'invalid']) {
  const format = ['edited', 'invalid'].includes(name) ? 'invoice' : name;
  const flow = read('/kit/workflows/' + format + '.json');
  const edit = flow.nodes.find(node => node.name === 'Sample data');
  const printer = flow.nodes.find(node => node.name === 'Fullbleed PDF');
  const input = JSON.parse(edit.parameters.jsonOutput);
  if (name === 'edited') {
    input.invoice.customer = 'New customer';
    input.invoice.items[0].quantity = 2;
    input.fileName = 'revised.pdf';
    edit.parameters.jsonOutput = JSON.stringify(input);
  }
  if (name === 'invalid') {
    input.invoice.items[0].unitPrice = '0.001';
    edit.parameters.jsonOutput = JSON.stringify(input);
    printer.continueOnFail = true;
  }
  // Only the test copy has a downstream Extract From File node.
  if (name !== 'invalid') {
    flow.nodes.push({ id: ids(), name: 'Read attachment', type: 'n8n-nodes-base.extractFromFile',
      typeVersion: 1, position: [750, 0], parameters: {
        operation: 'binaryToPropery', binaryPropertyName: 'data', destinationKey: 'encoded', options: {},
      } });
    flow.connections['Fullbleed PDF'] = { main: [[{ node: 'Read attachment', type: 'main', index: 0 }]] };
  }
  flow.id = ids();
  flow.name += ' - ' + name;
  records.push({ flow, input, name });
}
writeFileSync('/tmp/inputs.json', JSON.stringify(records.map(r => r.flow)));
run('import:workflow', '--input=/tmp/inputs.json');
run('export:workflow', '--all', '--output=/tmp/imported.json');
const imported = read('/tmp/imported.json');
assert.equal(imported.length, records.length);

function execution(raw) {
  // n8n logs pretty-printed JSON at info level, between other log lines.
  for (const match of raw.matchAll(/^\{\r?\n[\s\S]*?^\}/gm)) {
    try {
      const data = JSON.parse(match[0]);
      if (data.data?.resultData) return data.data.resultData;
    } catch {}
  }
  throw Error('The CLI did not return a workflow result');
}

for (const { name, flow, input } of records) {
  const copy = imported.find(item => item.id === flow.id);
  assert.deepEqual(copy.nodes, flow.nodes);
  assert.deepEqual(copy.connections, flow.connections);
  const result = execution(run('execute', '--id=' + flow.id, '--rawOutput'));
  assert.ok(!result.error, 'Failed execution for ' + name);
  const items = result.runData['Fullbleed PDF'][0].data.main[0];
  assert.equal(items.length, 1);
  const [item] = items;
  if (name === 'invalid') {
    assert.match(item.json.error, /unitPrice/);
    assert.equal(item.binary, undefined);
    console.log('RESULT ' + JSON.stringify({ name, version, rejected: true }));
    continue;
  }
  assert.deepEqual(item.json, input);
  assert.equal(item.pairedItem.item, 0);
  const file = item.binary.data;
  assert.equal(file.fileName, input.fileName);
  assert.equal(file.mimeType, 'application/pdf');
  const encoded = result.runData['Read attachment'][0].data.main[0][0].json.encoded;
  const pdf = Buffer.from(encoded, 'base64');
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const sha256 = createHash('sha256').update(pdf).digest('hex');
  console.log('RESULT ' + JSON.stringify({ name, version, file: file.fileName, sha256, encoded }));
}

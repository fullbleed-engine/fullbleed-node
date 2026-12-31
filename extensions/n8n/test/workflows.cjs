// SPDX-License-Identifier: MIT
// Generate the manual examples from the same fixtures used in the render tests.
'use strict';
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { strictEqual } = require('node:assert/strict');
const { example } = require('./harness.cjs');

const exampleNames = { html: 'Workshop pass from HTML', markdown: 'Report from Markdown', invoice: 'Invoice from JSON' };
function link(node) { return { main: [[{ node, type: 'main', index: 0 }]] }; }
for (const [format, source] of Object.entries(example)) {
  const params = { format, field: 'data', paper: source.paper || 'A4', css: source.css || '', fileName: '={{ $json.fileName }}' };
  const key = format === 'markdown' ? 'output' : format;
  params[format] = '={{ $json.' + key + ' }}';
  const jsonOutput = JSON.stringify({ [key]: source[format], fileName: source.fileName }, null, 2);
  const workflow = {
    name: 'Fullbleed PDF - ' + exampleNames[format],
    active: false,
    nodes: [
      { id: 'start', name: 'Start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} },
      { id: 'edit', name: 'Sample data', type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [240, 0],
        parameters: { mode: 'raw', jsonOutput, options: {} } },
      { id: 'export', name: 'Fullbleed PDF', type: 'CUSTOM.fullbleedPdf', typeVersion: 1, position: [480, 0], parameters: params },
      { id: 'instructions', name: 'Try the example', type: 'n8n-nodes-base.stickyNote', typeVersion: 1, position: [-20, -220],
        parameters: { width: 670, height: 170, color: 4,
          content: '## ' + exampleNames[format] + '\nRun the workflow, select **Fullbleed PDF**, then download **data** from the Binary tab. Edit **Sample data** and run it again. Connect an upload or email node only when ready to share the PDF.' } },
    ],
    connections: { Start: link('Sample data'), 'Sample data': link('Fullbleed PDF') },
    settings: { executionOrder: 'v1' },
  };
  const path = join(__dirname, '..', 'workflows', format + '.json');
  const content = JSON.stringify(workflow, null, 2) + '\n';
  if (process.argv[2] === '--write') writeFileSync(path, content);
  else strictEqual(readFileSync(path, 'utf8'), content, 'Update ' + path + ' with node test/workflows.cjs --write');
}

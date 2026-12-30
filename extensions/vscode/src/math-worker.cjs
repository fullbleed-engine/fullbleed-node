// SPDX-License-Identifier: MIT
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const { prepareMarkdownWithMath } = require('fullbleed/markdown');

// One document per worker. The editor can cancel TeX conversion mid-expression.
const { source, settings } = workerData;
prepareMarkdownWithMath(source, settings).then(
  value => parentPort.postMessage({ value }),
  error => parentPort.postMessage({ error: error.message }),
);

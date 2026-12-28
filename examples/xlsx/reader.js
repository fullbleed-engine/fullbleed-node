// SPDX-License-Identifier: MIT
import * as XLSX from './xlsx.mjs';
import { readWorkbook } from './workbook.mjs';

self.onmessage = event => {
  try {
    self.postMessage({ sheets: readWorkbook(XLSX, new Uint8Array(event.data)) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

// SPDX-License-Identifier: MIT
// A separate fixture. Never included in the deployed application bundle.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DataGrid, useGridApiRef, type GridColDef } from '@mui/x-data-grid';
import { downloadGridPdf, prepareGridPdf } from './gridPdf';

const rows = [{
  id: 1, code: '0019', contact: 'DO-NOT-PRINT', token: 'MASKED', internal: 'SECRET',
  hidden: 'HIDDEN', empty: null, zero: 0, label: '<em>A & B</em>', object: { x: 1 },
}];
const columns: GridColDef[] = [
  { field: 'code', headerName: 'Code' },
  { field: 'contact', disableExport: true },
  { field: 'token', valueFormatter: () => null },
  { field: 'internal' },
  { field: 'hidden' },
  { field: 'empty' },
  { field: 'zero' },
  { field: 'label', renderCell: () => <b>Custom widget</b> },
  { field: 'object', renderCell: () => 'Widget' },
];

function Probe() {
  const ref = useGridApiRef();
  const [status, setStatus] = useState('Pending');
  useEffect(() => {
    const capture = (fields: string[]) => prepareGridPdf(ref, { fields, scope: 'all' }).html;
    const fails = (fields: string[], message: string) => {
      try { capture(fields); } catch (e) { return e instanceof Error && e.message.includes(message); }
      return false;
    };
    try {
      const html = capture(['label', 'zero', 'hidden', 'code', 'token', 'empty', 'contact']);
      const text = html.replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' ');
      if (text !== 'Code token empty zero label 0019 0 &lt;em&gt;A &amp; B&lt;/em&gt;' ||
          /SECRET|MASKED|DO-NOT-PRINT|HIDDEN|Custom widget/.test(html) ||
          !fails(['hidden', 'contact'], 'printable column') || !fails(['object'], 'valueFormatter')) {
        throw new Error('Unexpected export ' + text);
      }
      setStatus('Passed');
    } catch (e) {
      setStatus(String(e));
    }
  }, [ref]);
  return <div style={{ height: 300 }}>
    <DataGrid apiRef={ref} rows={rows} columns={columns} columnVisibilityModel={{ hidden: false }}/>
    <button onClick={() => downloadGridPdf(ref, {
      fields: ['code', 'zero', 'contact', 'token', 'hidden'],
      scope: 'all', title: 'Download check', fileName: 'codes.pdf',
      assetBaseUrl: new URL('./fullbleed/', document.baseURI),
    }).catch(error => setStatus(String(error)))}>Save codes</button>
    <output>{status}</output>
  </div>;
}
createRoot(document.getElementById('app')!).render(<Probe />);

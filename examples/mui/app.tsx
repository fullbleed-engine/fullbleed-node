// SPDX-License-Identifier: MIT
import { useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DataGrid, useGridApiRef, type GridPaginationModel, type GridRowSelectionModel, type GridSortModel,
} from '@mui/x-data-grid';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { prepareGridPdf, type GridPdfScope } from './gridPdf';
import { columns, observations } from './observations';
import { usePreview } from './usePreview';

declare const PROJECT_URL: string;
const theme = createTheme({
  typography: { fontFamily: 'Inter, system-ui, sans-serif', fontSize: 14 },
  palette: { primary: { main: '#08685e' }, text: { primary: '#162f37', secondary: '#425f64' } },
});
const labels = { all: 'All matches', page: 'This page', selected: 'Selected' };
const scopes = Object.keys(labels) as GridPdfScope[];
const printStyle = `
  @page {
    margin: 46pt 34pt 41pt;
    @top-left { content: "WEST BAY    /    FIELD NOTES"; font: 700 8pt Inter; color: #126559 }
    @top-right { content: "COASTAL SURVEY     01"; font: 8pt Inter; color: #455d62 }
  }
  body { color: #142f36 }
  .fb-heading { border-top: 1pt solid #116558; padding: 11pt 0 17pt }
  .fb-title { font-size: 30pt; line-height: 33pt }
  .fb-subtitle { color: #455d62 }
  th { background: #153c41; padding: 7pt; font-size: 9pt }
  td { padding: 5pt 7pt; font-size: 9pt; line-height: 12pt }
  td.fb-col-1 { color: #95501d }
  tbody tr:nth-child(even) td { background: #f0f5f2 }
  .fb-col-1 { width: 17% }
  .fb-col-2 { width: 38% }
`;

function PagePreview({ pages }: { pages: string[] }) {
  const [index, go] = useState(0);
  return <>
    <div className="pager">
      <strong>PDF preview</strong>
      <button aria-label="Previous PDF page" disabled={!index} onClick={() => go(index - 1)}>‹</button>
      <span aria-live="polite">{index + 1} of {pages.length}</span>
      <button aria-label="Next PDF page" disabled={index + 1 === pages.length} onClick={() => go(index + 1)}>›</button>
    </div>
    <div className="paper">
      <a href={pages[index]} target="_blank" rel="noopener" title="Open full-size preview">
        <img src={pages[index]} alt={'Shorebird survey, PDF preview page ' + (index + 1)} />
      </a>
    </div>
  </>;
}

function App() {
  const apiRef = useGridApiRef();
  const [scope, setScope] = useState<GridPdfScope>('all');
  const [search, setSearch] = useState('');
  const [counts, showCounts] = useState(true);
  const [sortModel, setSort] = useState<GridSortModel>([]);
  const [paginationModel, setPage] = useState<GridPaginationModel>({ page: 0, pageSize: 7 });
  const [rowSelectionModel, setSelection] = useState<GridRowSelectionModel>({ type: 'include', ids: new Set() });
  const [attempt, retry] = useState(0);
  const filterModel = useMemo(() => ({
    items: [], quickFilterValues: search.trim() ? [search.trim()] : [],
  }), [search]);
  const columnVisibilityModel = useMemo(() => ({ count: counts }), [counts]);

  // Wait for the controlled view to reach the grid, then read the selectors.
  const request = useCallback(() => prepareGridPdf(apiRef, {
    fields: ['id', 'species', 'station', 'count'],
    scope, title: 'Shorebird survey', css: printStyle,
    subtitle: 'West Bay    /    ' + labels[scope] + '    /    Fictional observations',
  }), [apiRef, scope, filterModel, columnVisibilityModel, sortModel, paginationModel, rowSelectionModel, attempt]);
  const result = usePreview(request);

  return <main>
    <nav>
      <a className="brand" href="https://docs.fullbleed.dev/">
        <svg width="26" height="28" viewBox="0 0 26 28" aria-hidden="true">
          <path d="M1 8V1h7m10 0h7v7M1 20v7h7m10 0h7v-7" stroke="currentColor" strokeWidth="2" fill="none"/>
          <path fill="#e36337" d="M5 6h16v10h-6v6H5z"/>
        </svg>Fullbleed
      </a>
      <a href="gridPdf.ts" download>Get gridPdf.ts ↓</a>
      <a className="source" href={PROJECT_URL} download>Download project</a>
    </nav>
    <header>
      <p className="kicker">REACT &nbsp; / &nbsp; MUI X COMMUNITY</p>
      <h1>Export MUI Data Grid to PDF</h1>
      <p>Filter the sightings, sort a column or select rows across pages. The PDF updates in your browser.</p>
      <a className="jump" href="#export">Jump to PDF export ↓</a>
    </header>
    <div className="workspace">
      <section className="grid-panel" aria-labelledby="log">
        <div className="line">
          <h2 id="log">West Bay <em> / </em> Shorebird survey</h2>
          <span className="sample">Sample data</span>
        </div>
        <div className="filters">
          <input type="search" aria-label="Filter sightings" placeholder="Search species or station" value={search}
            onChange={e => { setSearch(e.target.value); setPage(p => ({ ...p, page: 0 })); }}/>
          <label><input type="checkbox" checked={counts} onChange={e => showCounts(e.target.checked)} /> Show counts</label>
        </div>
        <div className="grid">
          <DataGrid apiRef={apiRef} aria-label="Shorebird sightings"
            rows={observations} columns={columns} rowHeight={47} columnHeaderHeight={44}
            filterModel={filterModel} sortModel={sortModel} onSortModelChange={setSort}
            paginationModel={paginationModel} onPaginationModelChange={setPage} pageSizeOptions={[7]}
            columnVisibilityModel={columnVisibilityModel} disableColumnMenu disableColumnResize
            checkboxSelection disableRowSelectionOnClick keepNonExistentRowsSelected
            rowSelectionModel={rowSelectionModel} onRowSelectionModelChange={setSelection}
            sx={{ border: 0, fontSize: 13, '--DataGrid-headerBg': '#eff4f1',
              '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 650 },
              '& .MuiDataGrid-cell[data-field="id"]': { color: '#965121', fontWeight: 650 },
              '& .MuiDataGrid-footerContainer': { fontSize: 12 },
              '& .MuiDataGrid-selectedRowCount': { display: { xs: 'none', sm: 'flex' } } }} />
        </div>
        <p className="caption">Observer names stay off the PDF. Try <button onClick={() => {
          setSearch('Salt Marsh'); setPage(p => ({ ...p, page: 0 })); setScope('all');
        }}>Salt Marsh</button> to print matching rows across pages.</p>
      </section>
      <section id="export" className="output" aria-label="PDF export">
        <fieldset>
          <legend>Rows to print</legend>
          <div className="choices">
            {scopes.map(s => <label key={s}>
              <input type="radio" name="scope" checked={scope === s} onChange={() => setScope(s)} />
              <span>{labels[s]}</span>
            </label>)}
          </div>
        </fieldset>
        {result?.state === 'ready'
          ? <a className="download" href={result.url} download="shorebird-survey.pdf">Download PDF <span aria-hidden="true">↓</span></a>
          : <button className="download" disabled>Download PDF</button>}
        {result?.state === 'ready' ? <PagePreview pages={result.pages} key={result.url} /> :
          <div className="placeholder" role="status">
            {result?.state === 'error' ? <><p>{result.message}</p><button onClick={() => retry(n => n + 1)}>Retry</button></>
              : <p>Preparing the PDF…</p>}
          </div>}
      </section>
    </div>
    <footer>Built with <a href="https://www.npmjs.com/package/fullbleed">fullbleed</a> and
      {' '}<a href="https://mui.com/x/react-data-grid/">MUI X Data Grid</a>.{' '}
      <a href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/mui">View source</a> · <a href="licenses.txt">Licenses</a></footer>
  </main>;
}

createRoot(document.getElementById('app')!).render(<ThemeProvider theme={theme}><App /></ThemeProvider>);

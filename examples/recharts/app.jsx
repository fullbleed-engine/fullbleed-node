// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from 'recharts';
import { createRenderer } from 'fullbleed/browser';
import { chartSvg } from './chart-svg.js';
import { months, series, stations } from './data.js';
import { report } from './report.js';

const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', location.href) });
const ticks = { fontSize: 14, fill: '#384c71' };

function Crossings({ data }) {
  return <ComposedChart width={686} height={226} data={data}
    margin={{ left: 0, top: 12, right: 4, bottom: 0 }}
    title="Monthly crossings" desc="The bars show 2025 and the line shows 2024.">
    <CartesianGrid vertical={false} stroke="#d3deee" />
    <XAxis dataKey="month" tick={ticks} interval={0} tickLine={false} axisLine={false} tickMargin={8} />
    <YAxis tick={ticks} width={54} tickLine={false} axisLine={false} tickMargin={10} />
    <Bar dataKey="current" fill="#2456ce" barSize={30} isAnimationActive={false} />
    <Line dataKey="previous" stroke="#df4a1b" strokeWidth={3}
      dot={{ fill: '#ffffff', r: 4, strokeWidth: 3 }} isAnimationActive={false} />
  </ComposedChart>;
}

// Only expose URLs for the current data, even before effect cleanup runs.
function usePreview(plot, name, data) {
  const [output, setOutput] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    const { signal } = controller;
    const urls = [];
    const link = (bytes, type) => {
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      urls.push(url);
      return url;
    };
    const start = performance.now();
    let frame;
    async function print() {
      if (signal.aborted) return;
      try {
        // Recharts draws the series after mounting. Do not print a partial chart.
        const el = plot.current;
        if (el.querySelectorAll('.recharts-line-dot').length !== data.length ||
            el.querySelectorAll('.recharts-bar-rectangle path[d]').length < data.filter(d => d.current).length ||
            el.querySelectorAll('text[orientation="bottom"]').length !== data.length ||
            !el.querySelector('text[orientation="left"]')) {
          if (performance.now() - start > 8000) throw new Error('The chart did not finish drawing.');
          frame = requestAnimationFrame(print);
          return;
        }
        const html = report(name, data, chartSvg(el));
        const { pdf, previews } = await renderer.renderPdf({ html, maxPages: 1, previewDpi: 120, signal });
        if (!signal.aborted) setOutput({ data,
          pdf: link(pdf, 'application/pdf'), preview: link(previews[0], 'image/png'),
          html: link(html, 'text/html;charset=utf-8'),
        });
      } catch (error) {
        if (!signal.aborted) setOutput({ data, error: error.message });
      }
    }
    const timer = setTimeout(print, 220);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      controller.abort();
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [plot, name, data, attempt]);
  return [output?.data === data ? output : null, () => { setOutput(null); retry(n => n + 1); }];
}

function Down() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18">
    <path d="M10 2v11m-5-5 5 5 5-5M3 13v4h14v-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </svg>;
}

function Demo() {
  const [station, setStation] = useState(stations[0]);
  const [values, setValues] = useState(() => station.current.map(String));
  const data = useMemo(() => series(station, values), [station, values]);
  const plot = useRef(null);
  const [output, retry] = usePreview(plot, station.name, data);
  function select(next) {
    setStation(next);
    setValues(next.current.map(String));
  }
  return <>
    <header><nav>
      <a href="https://docs.fullbleed.dev/" className="brand">
        <svg width="25" height="25" aria-hidden="true" viewBox="0 0 32 32">
          <path fill="currentColor" d="M2 2h18v6H8v14H2zM12 10h18v20H12z"/>
        </svg> Fullbleed
      </a>
      <a className="source" href={PROJECT_URL} download><Down /> Download source</a>
    </nav></header>
    <main>
      <div className="lead">
        <h1>Recharts to PDF</h1>
        <p>Pick a bike counter and edit the monthly counts. Print the chart and its data on one page, right in your browser.</p>
        <div className="tabs" role="group" aria-label="Bike counter">
          {stations.map(s => <button key={s.name} aria-pressed={station === s}
            onClick={() => { if (s !== station) select(s); }}>{s.name}</button>)}
        </div>
      </div>
      <div className="chart">
        <div className="chart-head">
          <h2>{station.name}</h2>
          <div className="legend"><span>2025</span><span>2024</span></div>
        </div>
        <div ref={plot}>
          {data ? <Crossings key={station.name + values.join(',')} data={data} /> :
            <div className="invalid" role="alert">Enter a whole number from 0 to 9999 for every month to update the PDF.</div>}
        </div>
      </div>
      <section className="edit">
        <div className="edit-head">
          <h2>2025 crossings</h2>
          <button className="reset" onClick={() => select(station)}>Reset counts</button>
        </div>
        <div className="fields">{months.map((month, i) => <label key={month}>
          {month}
          <input type="text" inputMode="numeric" autoComplete="off" aria-invalid={!/^\d{1,4}$/.test(values[i])}
            value={values[i]} onChange={e => setValues(values.map((v, j) => i === j ? e.target.value : v))} />
        </label>)}</div>
      </section>
      <p className="note">Fictional stations. Changing stations resets your edits.</p>
      <div className="downloads">
        {output?.pdf ? <>
          <a className="primary" download="cycling.pdf" href={output.pdf}><Down /> Download PDF</a>
          <a className="secondary" download="cycling.html" href={output.html}>Save HTML</a>
        </> : <button className="primary" disabled><Down /> Download PDF</button>}
      </div>
      <aside aria-label="PDF preview">
        <div className="paper">
          {!data ? <p>Check the monthly counts to continue.</p> : output?.preview ?
            <a href={output.pdf} target="_blank" rel="noopener" title="Open the PDF in a new tab">
              <img src={output.preview} alt={station.name + ' report, page 1'} />
            </a> : output?.error ?
            <div role="alert">{output.error} <button onClick={retry}>Try again</button></div>
            : <p role="status">Preparing PDF…</p>}
        </div>
        <div className="caption"><span>PDF preview</span><span>A4 &nbsp; / &nbsp; 1 page</span></div>
      </aside>
      <details>
        <summary>Use this in your React app</summary>
        <p>Download the source and copy <code>chart-svg.js</code>. Wrap a single mounted bar or line chart in a div with a ref.
          Turn off animation on each series. When the chart has finished drawing, pass its SVG to Fullbleed.</p>
        <pre>{`import { createRenderer } from 'fullbleed/browser';
import { chartSvg } from './chart-svg.js';

const renderer = createRenderer({
  assetBaseUrl: '/fullbleed/',
});
const { pdf } = await renderer.renderPdf({
  html: chartSvg(ref.current),
  css: '@page { size: A4; margin: 12mm }',
});`}</pre>
        <p>For setup and the page layout, see the project README. To reprint your changes with Node.js 22+, save the HTML
          in a fresh folder and run <code>npx fullbleed@0.16.0 render cycling.html</code>.</p>
      </details>
    </main>
    <footer><a href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/recharts">React source</a>
      <a href="https://docs.fullbleed.dev/guides/react-pdf/">React guide</a>
      <a href="./licenses.txt">Licenses</a>
      <a href="./fullbleed/THIRD_PARTY_NOTICES.txt">Engine notices</a></footer>
  </>;
}

createRoot(document.getElementById('root')).render(<Demo />);

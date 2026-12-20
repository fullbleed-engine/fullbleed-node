// SPDX-License-Identifier: MIT
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PdfDownloadButton, usePdf } from 'fullbleed/react';
import { Ticket, sessions, sample } from './Ticket.jsx';
import css from './ticket.css';

const assetBaseUrl = new URL('./fullbleed/', document.baseURI);
const settings = { assetBaseUrl, css, maxPages: 1, previewDpi: 144 };

function App() {
  const target = useRef(null);
  const frame = useRef(null);
  const [guest, setGuest] = useState(sample.guest);
  const [seat, setSeat] = useState(sample.seat);
  const [session, setSession] = useState(sample.session);
  const [proof, setProof] = useState(null);
  const [scale, setScale] = useState(1);
  const { render, cancel, loading, error } = usePdf(target, settings);
  const valid = Boolean(guest.trim());

  useEffect(() => {
    const resize = new ResizeObserver(([box]) => setScale(box.contentRect.width / 576));
    resize.observe(frame.current);
    return () => resize.disconnect();
  }, []);
  useEffect(() => () => { if (proof) URL.revokeObjectURL(proof); }, [proof]);

  async function preview() {
    if (proof) return setProof(null);
    const result = await render();
    if (result) setProof(URL.createObjectURL(new Blob([result.previews[0]], { type: 'image/png' })));
  }
  function edit(update) {
    return event => {
      cancel();
      setProof(null);
      update(event.target.value);
    };
  }

  return <>
    <header>
      <a className="brand" href="https://docs.fullbleed.dev/"><span aria-hidden="true">◩</span> Fullbleed</a>
      <a href="./tailwind/">Tailwind certificate</a>
      <a href="https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/react-print">View JSX ↗</a>
    </header>
    <main>
      <section className="intro">
        <p className="kicker">REACT &nbsp; / &nbsp; PRINT EXAMPLE</p>
        <h1>Make a ticket</h1>
        <p>Edit the React component’s data. Check the printed page, then download the PDF. Everything runs in this tab.</p>
      </section>
      <section className="studio">
        <div className="editor">
          <label>Guest name<input autoComplete="off" maxLength={20} value={guest} onChange={edit(setGuest)} /></label>
          <div className="fields">
            <label>Session<select value={session} onChange={edit(setSession)}>
              {sessions.map(day => <option key={day}>{day}</option>)}
            </select></label>
            <label>Seat<select value={seat} onChange={edit(setSeat)}>
              {['A01', 'A02', 'B07', 'B08', 'C11', 'C12'].map(code => <option key={code}>{code}</option>)}
            </select></label>
          </div>
          <PdfDownloadButton targetRef={target} assetBaseUrl={assetBaseUrl} css={css}
            options={{ maxPages: 1 }} disabled={!valid} fileName={`folio-${seat}.pdf`} className="primary" />
          <button type="button" disabled={!valid} onClick={loading ? cancel : preview}>
            {loading ? 'Cancel preview' : proof ? 'Show React component' : 'Preview printed page'}
          </button>
          {error && <p role="alert">{error.message}</p>}
        </div>
        <figure>
          <div className="frame" ref={frame}>
            <div style={{ transform: `scale(${scale})` }} className="scaled">
              <div ref={target}><Ticket guest={guest.trim()} session={session} seat={seat} /></div>
            </div>
            {proof && <img src={proof} alt="PDF preview of this ticket" />}
          </div>
          <figcaption aria-live="polite">
            <span>{proof ? 'Rendered PDF · 144 dpi' : 'React component'}</span><span>6 × 3½ in</span>
          </figcaption>
        </figure>
      </section>
      <footer>
        <div><strong>Use your own JSX</strong><p>Run this example in a browser or generate the same ticket in Node.js.</p></div>
        <a href="https://fullbleed-engine.github.io/fullbleed-node/react/fullbleed-react.zip">Download React project ↓</a>
        <a href="https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/react.md">Read the React guide ↗</a>
      </footer>
    </main>
  </>;
}

createRoot(document.getElementById('app')).render(<StrictMode><App /></StrictMode>);

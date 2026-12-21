// SPDX-License-Identifier: MIT
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PdfDownloadButton, usePdf } from 'fullbleed/react';
import { Certificate, certificate, paper, palettes } from './Certificate.jsx';

const assetBaseUrl = new URL('../fullbleed/', document.baseURI);
const settings = { tailwind: true, css: paper, previewDpi: 144, maxPages: 1, assetBaseUrl };
const project = 'https://github.com/fullbleed-engine/fullbleed-node/blob/main/examples/react-print/';
const courses = ['Type & Identity', 'Printmaking', 'Editorial Layout', 'Bookbinding'];

function saveTemplate(element) {
  // outerHTML escapes the React text nodes. Ship just the chosen template and page rule.
  const file = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Certificate</title>' +
    '<style>' + paper + '</style></head>\n<body>' + element.outerHTML + '</body></html>\n';
  const link = document.createElement('a');
  link.download = 'certificate.html';
  link.href = URL.createObjectURL(new Blob([file], { type: 'text/html' }));
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function App() {
  const target = useRef(null);
  const [fields, change] = useState(certificate);
  const [preview, setPreview] = useState(null);
  const { render, cancel, error } = usePdf(target, settings);
  const valid = Boolean(fields.person.trim());
  const ready = valid && preview?.fields === fields;

  useEffect(() => {
    if (!valid) return;
    let live = true, url;
    const timer = setTimeout(async () => {
      const result = await render();
      if (!live || !result) return;
      url = URL.createObjectURL(new Blob([result.previews[0]], { type: 'image/png' }));
      setPreview({ fields, url });
    }, 250);
    return () => {
      live = false;
      cancel();
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [fields, render, cancel, valid]);

  return <>
    <header>
      <a className="brand" href="https://docs.fullbleed.dev/"><span aria-hidden="true">◩</span> Fullbleed</a>
      <nav><a href={project + 'Certificate.jsx'}>View JSX ↗</a><a href="../fullbleed-react.zip">React project ↓</a></nav>
    </header>
    <main>
      <div className="title">
        <div className="eyebrow">React &nbsp; / &nbsp; Tailwind CSS</div>
        <h1>Make a certificate</h1>
        <p>Try the design with your name. The PDF is made on this device.</p>
      </div>
      <section className="editor" aria-label="Certificate editor">
        <div className="controls">
          <label>Recipient<input maxLength={24} value={fields.person} autoComplete="off" onChange={event =>
            change({ ...fields, person: event.target.value })} /></label>
          <label>Course<select value={fields.course} onChange={event => change({ ...fields, course: event.target.value })}>
            {courses.map(course => <option key={course}>{course}</option>)}
          </select></label>
          <fieldset><legend>Palette</legend>
            {Object.entries(palettes).map(([title, { ink }]) =>
              <label key={title} className="swatch">
                <input type="radio" name="palette" value={title} style={{ accentColor: ink }}
                  checked={fields.palette === title} onChange={() => change({ ...fields, palette: title })} />
                <span style={{ background: ink }} />{title}
              </label>)}
          </fieldset>
          <PdfDownloadButton tailwind targetRef={target} fileName="certificate.pdf" css={paper}
            assetBaseUrl={assetBaseUrl} options={{ maxPages: 1 }} disabled={!ready} />
          <p className="hint">Fictional school and course. Use the project to adapt the wording and seal.</p>
        </div>
        <figure aria-busy={valid && !ready && !error}>
          <div className="paper">
            {ready ? <img src={preview.url} alt={`Certificate for ${fields.person}, ${fields.course}`} /> :
              <div role="status">{!valid ? 'Enter a recipient to preview the PDF.' :
                error ? 'Could not print this name. Try another or reload the page.' : 'Preparing the printed page…'}</div>}
          </div>
          <figcaption><span>PDF preview</span><span>10 × 6.75 in &nbsp; / &nbsp; 1 page</span></figcaption>
        </figure>
      </section>
      <section className="source">
        <div>
          <h2>Print it from your terminal</h2>
          <p>Save the <button disabled={!ready} onClick={() => saveTemplate(target.current)}>HTML template</button> with your edits.
            Run this beside it with Node.js 22 or newer. Pick a folder without a certificate.pdf.</p>
        </div>
        <pre><code>npx fullbleed@0.16.0 render certificate.html --tailwind</code></pre>
      </section>
      <div hidden><Certificate {...fields} printRef={target} /></div>
    </main>
  </>;
}
createRoot(document.getElementById('app')).render(<StrictMode><App /></StrictMode>);

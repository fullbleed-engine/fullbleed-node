// SPDX-License-Identifier: MIT
import { useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { prepareElement } from 'fullbleed/browser';
import { PdfDownloadButton, usePdf } from 'fullbleed/react';

const css = '@page { size: 300pt 180pt; margin: 0 } body { margin: 0 } .price { color: #fff }';
function Sample() {
  const ref = useRef(null);
  const { render } = usePdf(ref, { css, copyStyles: true, copyCanvas: true, copyFormValues: true });
  async function compare() {
    const job = prepareElement(ref.current, { css, copyStyles: true, copyCanvas: true, copyFormValues: true });
    const result = await render();
    if (result) window.example = { job, pdf: Array.from(result.pdf) };
  }
  return <>
    <style>{`
      body { --paper: #174f45; margin: 0 }
      .receipt { color: white; font-size: 18px; padding: 24px; background: var(--paper) }
      .price { color: #efb53c; font-size: 24px }
    `}</style>
    <article ref={ref} className="receipt">Canvas print
      <div className="price">$45.00</div><canvas width="72" height="12" /><span data-fullbleed-skip="">Internal</span>
      <input data-fullbleed-value="" defaultValue="Draft" />
    </article>
    <PdfDownloadButton targetRef={ref} copyStyles copyCanvas copyFormValues css={css} fileName="order.pdf" />
    <button onClick={compare}>Check hook</button>
  </>;
}

createRoot(document.getElementById('app')).render(<Sample />);

// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { createContext, createElement as h, useContext, useId } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRenderQueue, FullbleedError, renderPdf } from 'fullbleed';
import { prepareReact, renderReactPdf } from 'fullbleed/react/server';
import { PdfDownloadButton } from 'fullbleed/react';

const required = createRequire(import.meta.url)('fullbleed/react/server');
const Theme = createContext('season');
const css = '@page { size: 220pt 160pt; margin: 12pt } .event { color: #452275 }';
function Card({ title }) {
  const id = useId();
  const theme = useContext(Theme);
  return h('article', { className: theme, id },
    h('h1', { style: { fontSize: 18 } }, title));
}
const ticket = h(Theme.Provider, { value: 'event' }, h(Card, { title: 'Light & <space>' }));

test('React static markup keeps context, classes, IDs, styles and escaped text', () => {
  const options = Object.freeze({ css, maxPages: 1 });
  const input = prepareReact(ticket, options);
  assert.deepEqual(input, { ...options, html: renderToStaticMarkup(ticket) });
  assert.equal(required.prepareReact, prepareReact);
  assert.equal(required.renderReactPdf, renderReactPdf);
  assert.match(input.html, /class="event" id="[^"]+"/);
  assert.match(input.html, /font-size:18px/);
  assert.match(input.html, /Light &amp; &lt;space&gt;/);
});

test('React, raw HTML and the queue print the same saved page with one preview', async () => {
  const options = { css, previewDpi: 72, maxPages: 1 };
  const queue = createRenderQueue();
  try {
    const plain = await renderPdf({ html: renderToStaticMarkup(ticket), ...options });
    assert.equal(plain.pages, 1);
    assert.equal(plain.previews.length, 1);
    assert.equal(plain.previews[0].readUInt32BE(16), 220);
    assert.deepEqual(await renderReactPdf(ticket, options), plain);
    assert.deepEqual(await queue.renderPdf(prepareReact(ticket, options)), plain);
  } finally { await queue.close(); }
});

test('invalid input and cancellation stop before components run, errors retain their cause', async () => {
  const error = new Error('invalid record');
  const fails = h(() => { throw error; });
  for (const el of [null, {}, 'markup', h(() => null)]) {
    assert.throws(() => prepareReact(el), { code: 'INVALID_INPUT' });
  }
  for (const opts of [{ html: 'override' }, [], null]) {
    await assert.rejects(renderReactPdf(fails, opts), { code: 'INVALID_INPUT' });
  }
  await assert.rejects(renderReactPdf(fails, { signal: AbortSignal.abort() }), { code: 'ABORTED' });
  await assert.rejects(renderReactPdf(fails), e => e === error);
  await assert.rejects(renderReactPdf(ticket, { maxPages: 0 }),
    error => error instanceof FullbleedError && error.code === 'INVALID_INPUT');
  assert.equal((await required.renderReactPdf(ticket, { css, isolation: 'process' })).pages, 1);
});

test('the client button renders on the server without browser globals or form submission', () => {
  const button = h(PdfDownloadButton, { targetRef: { current: null }, className: 'action' }, 'Print');
  assert.match(renderToStaticMarkup(button), /<button class="action" type="button" aria-busy="false">Print<\/button>/);
});

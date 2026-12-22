// SPDX-License-Identifier: MIT
'use client';

import { createElement, Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRenderer, FullbleedError, prepareElement } from 'fullbleed/browser';
import { elementTools } from './element.js';

const tools = elementTools(message => { throw new FullbleedError('INVALID_INPUT', message); });
const commit = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const idle = { loading: false, error: null };

// Options objects and refs may be created inline. Compare committed inputs,
// not the identity of the options bag. Treat supplied binary data as immutable.
function snapshot(targetRef, { assetBaseUrl = '/fullbleed/', fileName = 'document.pdf', copyStyles, ...options }) {
  const element = targetRef.current;
  const { html, css } = prepareElement(element, { assets: options.assets, css: options.css, copyStyles });
  return { element, html, assetBaseUrl: String(assetBaseUrl), fileName, options: { ...options, css } };
}

function unchanged(a, b) {
  if (a.element !== b.element || a.html !== b.html || a.assetBaseUrl !== b.assetBaseUrl ||
      a.fileName !== b.fileName) return false;
  const { assets: left = {}, fonts: before = [], ...opts } = a.options;
  const { assets: right = {}, fonts: after = [], ...next } = b.options;
  return Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(key => left[key] === right[key]) &&
    before.length === after.length && before.every((font, i) => font === after[i] ||
      (font.data && font.data === after[i]?.data && font.name === after[i]?.name)) &&
    Object.keys(opts).length === Object.keys(next).length &&
    Object.keys(opts).every(key => Object.is(opts[key], next[key]));
}

export function usePdf(targetRef, options = {}) {
  const [state, setState] = useState(idle);
  const current = useRef(null);
  const active = useRef(null);

  // Commit after React has attached refs. A discarded concurrent render
  // must not change which document an in-flight request can download.
  commit(() => { current.current = () => snapshot(targetRef, options); });
  commit(() => () => {
    current.current = null;
    active.current?.abort();
    active.current = null;
  }, []);

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    if (current.current) setState(idle);
  }, []);

  const start = useCallback(async save => {
    if (!current.current) return null;
    active.current?.abort();
    const job = new AbortController();
    active.current = job;
    setState({ loading: true, error: null });
    try {
      const input = current.current();
      if (save) tools.filename(input.fileName);
      const renderer = createRenderer({ assetBaseUrl: input.assetBaseUrl });
      const { tailwind = false, ...options } = input.options;
      if (typeof tailwind !== 'boolean') throw new FullbleedError('INVALID_INPUT', 'tailwind must be a boolean.');
      let document = { ...options, html: input.html, signal: job.signal };
      if (tailwind) {
        const { prepareTailwind } = await import('fullbleed/tailwind');
        if (active.current !== job) return null;
        try {
          document = await prepareTailwind(document);
        } catch (cause) {
          throw new FullbleedError('INVALID_INPUT', 'Could not prepare Tailwind CSS. ' + cause.message, { cause });
        }
        if (active.current !== job) return null;
      }
      const result = await renderer.renderPdf(document);
      if (active.current !== job) return null;
      if (!input.element.isConnected || !unchanged(input, current.current())) {
        throw new FullbleedError('DOCUMENT_CHANGED', 'The document changed. Try again to print the latest version.');
      }
      if (save) tools.download(result, input.fileName);
      if (active.current === job) setState(idle);
      return result;
    } catch (cause) {
      if (active.current === job) {
        const error = cause instanceof FullbleedError ? cause :
          new FullbleedError('RENDER_FAILED', 'Could not generate the PDF.', { cause });
        setState({ loading: false, error });
      }
      return null;
    } finally {
      if (active.current === job) active.current = null;
    }
  }, []);

  const render = useCallback(() => start(false), [start]);
  const download = useCallback(() => start(true), [start]);
  return { ...state, render, download, cancel };
}

export function PdfDownloadButton({
  targetRef, assetBaseUrl, fileName, css, copyStyles, tailwind, options, children = 'Download PDF',
  pending = 'Preparing PDF…', onClick, disabled, ...props
}) {
  const { download, loading, error } = usePdf(targetRef, { ...options, assetBaseUrl, fileName, css, copyStyles, tailwind });
  function print(event) {
    onClick?.(event);
    if (!event.defaultPrevented && !loading) void download();
  }
  return createElement(Fragment, null,
    createElement('button', {
      ...props, type: 'button', disabled: disabled || loading, 'aria-busy': loading, onClick: print,
    }, loading ? pending : children),
    error && createElement('span', { role: 'alert', 'data-fullbleed-status': '' }, error.message),
  );
}

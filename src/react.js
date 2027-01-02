// SPDX-License-Identifier: MIT
'use client';

import { createElement, Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRenderer, FullbleedError } from 'fullbleed/browser';
import { snapshot, tools, unchanged } from './element-job.js';

const commit = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const idle = { loading: false, error: null };

export function usePdf(targetRef, options = {}) {
  const [state, setState] = useState(idle);
  const current = useRef(null);
  const active = useRef(null);

  // Commit after React has attached refs. A discarded concurrent render
  // must not change which document an in-flight request can download.
  commit(() => { current.current = () => snapshot(targetRef.current, options); });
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
  targetRef, assetBaseUrl, fileName, css, copyStyles, copyCanvas, copyFormValues, tailwind, options, children = 'Download PDF',
  pending = 'Preparing PDF…', onClick, disabled, ...props
}) {
  const { download, loading, error } = usePdf(targetRef, { ...options, assetBaseUrl, fileName, css, copyStyles, copyCanvas, copyFormValues, tailwind });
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

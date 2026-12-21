// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { createRenderer } from 'fullbleed/browser';
import type { PreparedTable } from 'fullbleed/table';

const renderer = createRenderer({ assetBaseUrl: new URL('./fullbleed/', location.href) });
type Request = () => PreparedTable;
type Result = { request: Request } & (
  { state: 'ready'; url: string; pages: string[] } | { state: 'error'; message: string }
);

// The request identity represents one grid view. Changing it immediately
// disables the old link, even while a worker is finishing the previous page.
export function usePreview(request: Request) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const urls: string[] = [];
    function url(bytes: Uint8Array<ArrayBuffer>, type: string) {
      const href = URL.createObjectURL(new Blob([bytes], { type }));
      urls.push(href);
      return href;
    }
    async function print() {
      try {
        const rendered = await renderer.renderPdf({ ...request(), signal, previewDpi: 96 });
        if (signal.aborted) return;
        setResult({ state: 'ready', request, url: url(rendered.pdf, 'application/pdf'),
          pages: rendered.previews.map(page => url(page, 'image/png')) });
      } catch (error) {
        if (!signal.aborted) setResult({ state: 'error', request,
          message: error instanceof Error ? error.message : 'Could not make this PDF.' });
      }
    }
    const timer = window.setTimeout(print, 170);
    return () => {
      clearTimeout(timer);
      controller.abort();
      urls.forEach(href => URL.revokeObjectURL(href));
    };
  }, [request]);
  return result?.request === request ? result : undefined;
}

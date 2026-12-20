// SPDX-License-Identifier: MIT
import type { ReactElement } from 'react';
import type { RenderOptions, RenderResult } from 'fullbleed';

export type ReactPdfOptions = Omit<RenderOptions, 'html'>;
/** Render a synchronous React tree to static HTML for a Fullbleed render or queue. */
export function prepareReact(element: ReactElement, options?: ReactPdfOptions): RenderOptions;
/** Print a synchronous React tree on Node. Resolve data before rendering. */
export function renderReactPdf(element: ReactElement, options?: ReactPdfOptions & {
  /** Compile Tailwind classes on the rendered markup, then append css. */
  tailwind?: boolean;
}): Promise<RenderResult>;

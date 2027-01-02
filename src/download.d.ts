// SPDX-License-Identifier: MIT
import type { BrowserRenderOptions, BrowserRenderResult } from './browser.js';

export type { BrowserRenderOptions, BrowserRenderResult } from './browser.js';
export { FullbleedError, engineVersion, version } from './browser.js';
export interface RenderElementOptions extends Omit<BrowserRenderOptions, 'html'> {
  /** Include selected presentation styles. Explicit print CSS comes last. Default false. */
  copyStyles?: boolean;
  /** Include canvas pixels as inline PNGs from a mounted element. Defaults to false. */
  copyCanvas?: boolean;
  /** Print current values of controls marked data-fullbleed-value as text. Defaults to false. */
  copyFormValues?: boolean;
}
export interface DownloadOptions extends RenderElementOptions {
  /** A filename ending in .pdf, without a directory. Default document.pdf. */
  fileName?: string;
}

/** Request a download if the selected content is still current. Resolves with the rendered bytes. */
export function downloadPdf(element: HTMLElement, options?: DownloadOptions): Promise<BrowserRenderResult>;
/** Render an element or template without requesting a download. */
export function renderElement(element: HTMLElement, options?: RenderElementOptions): Promise<BrowserRenderResult>;
/** Render a trusted HTML string without requesting a download. */
export function renderPdf(options: BrowserRenderOptions): Promise<BrowserRenderResult>;
/** Public URL of the bundled license notices in this build. */
export function getNoticesUrl(): string;

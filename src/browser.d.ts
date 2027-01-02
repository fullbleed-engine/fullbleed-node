// SPDX-License-Identifier: MIT
import type { BatchOptions, BatchRecordReport } from './batch.js';
export type { BatchOptions, BatchRecordReport, MissingGlyph } from './batch.js';
export interface BrowserRendererOptions {
  /** Same-origin directory URL ending in /, containing the copied browser assets. */
  assetBaseUrl: string | URL;
}
export interface BrowserRenderOptions {
  html: string;
  css?: string;
  /** Default true: prepend the package's Inter body rule. False passes CSS unchanged. */
  defaultStyles?: boolean;
  /** Font bytes use intrinsic family names. Named TTF/OTF files also support CSS @font-face URL aliases. */
  fonts?: readonly (Uint8Array | { readonly name: string; readonly data: Uint8Array })[];
  /** Relative names referenced as assets/name.svg in document HTML/CSS. */
  assets?: Readonly<Record<string, Uint8Array>>;
  /** 0 disables previews (default); otherwise 36–300 DPI. */
  previewDpi?: number;
  /** Includes worker startup and asset loading. Default: 30000 ms. */
  timeoutMs?: number;
  maxPages?: number;
  allowMissingGlyphs?: boolean;
  signal?: AbortSignal;
}
export interface BrowserRenderResult {
  pdf: Uint8Array<ArrayBuffer>;
  previews: Uint8Array<ArrayBuffer>[];
  pages: number;
  missingGlyphs: number;
  engineVersion: string;
}
export interface BrowserRenderer {
  renderPdf(options: BrowserRenderOptions): Promise<BrowserRenderResult>;
  /** Compile once per request; template and records share the 4,000,000 UTF-8 byte limit. */
  renderPdfBatch(options: BrowserBatchRenderOptions): Promise<BrowserBatchRenderResult>;
}
export interface BrowserBatchRenderOptions extends BrowserRenderOptions, BatchOptions {}
export interface ElementOptions extends Pick<BrowserRenderOptions, 'assets' | 'css'> {
  /** Include selected computed styles from a mounted element. Defaults to false. */
  copyStyles?: boolean;
  /** Include canvas pixels as inline PNGs from a mounted element. Defaults to false. */
  copyCanvas?: boolean;
  /** Print current values of controls marked data-fullbleed-value as text. Defaults to false. */
  copyFormValues?: boolean;
}
/** Snapshot an HTML element for renderPdf. Print CSS follows any copied rules. */
export function prepareElement(element: HTMLElement, options?: ElementOptions):
  { html: string; css: string; assets?: BrowserRenderOptions['assets'] };
export interface BrowserBatchRenderResult extends BrowserRenderResult {
  records: BatchRecordReport[];
}
export class FullbleedError extends Error {
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions);
}
export function createRenderer(options: BrowserRendererOptions): BrowserRenderer;
export const version: string;
export const engineVersion: string;

// SPDX-License-Identifier: MIT
import type { BrowserRenderOptions, BrowserRenderResult } from 'fullbleed/download' with { 'resolution-mode': 'import' };

/** Compatible with Quill's Op type. Only complete insert-only documents are printable. */
export interface QuillOperation {
  readonly insert?: string | Readonly<Record<string, unknown>>;
  readonly attributes?: Readonly<Record<string, unknown>>;
}
export interface QuillDelta { readonly ops: readonly QuillOperation[]; }
export type QuillSource = QuillDelta | readonly QuillOperation[] | { getContents(): QuillDelta };

export interface QuillOptions {
  paper?: 'A4' | 'Letter';
  theme?: 'field' | 'studio' | 'ink';
  /** Trusted print CSS appended after the theme. */
  css?: string;
  /** Match the exact image src. Only PNG and JPEG bytes, no external fetching. */
  images?: Readonly<Record<string, Uint8Array>>;
}
export interface PreparedQuill {
  html: string;
  css: string;
  defaultStyles: false;
  assets: Record<string, Uint8Array>;
}
export interface QuillDownloadOptions extends QuillOptions,
  Omit<BrowserRenderOptions, 'html' | 'css' | 'assets' | 'defaultStyles'> {
  /** Defaults to document.pdf. */
  fileName?: string;
}

/** Format a complete document for renderPdf. Use getContents(), not a change event's patch. */
export function prepareQuill(source: QuillSource, options?: QuillOptions): PreparedQuill;
/** Download the rendered document in a browser if its contents are still current. */
export function downloadQuillPdf(source: QuillSource, options?: QuillDownloadOptions): Promise<BrowserRenderResult>;

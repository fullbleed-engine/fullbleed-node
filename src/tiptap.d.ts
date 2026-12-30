// SPDX-License-Identifier: MIT
import type { BrowserRenderOptions, BrowserRenderResult } from 'fullbleed/download' with { 'resolution-mode': 'import' };

/** A structural input type so using saved drafts requires no editor installation. */
export interface TiptapNode {
  readonly type?: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly marks?: readonly { readonly type: string; readonly attrs?: Readonly<Record<string, unknown>> }[];
  readonly content?: readonly TiptapNode[];
}
export type TiptapSource = TiptapNode | { getJSON(): TiptapNode; readonly isDestroyed?: boolean };

export interface TiptapOptions {
  /** Defaults to A4. */
  paper?: 'A4' | 'Letter';
  /** Defaults to field. */
  theme?: 'field' | 'studio' | 'ink';
  /** Trusted print rules appended after the selected theme. */
  css?: string;
  /** Exact image src values mapped to local PNG or JPEG bytes. Never fetched. */
  images?: Readonly<Record<string, Uint8Array>>;
}
export interface PreparedTiptap {
  html: string;
  css: string;
  defaultStyles: false;
  assets: Record<string, Uint8Array>;
}
export interface TiptapDownloadOptions extends TiptapOptions,
  Omit<BrowserRenderOptions, 'html' | 'css' | 'assets' | 'defaultStyles'> {
  /** A simple filename ending in .pdf. Defaults to document.pdf. */
  fileName?: string;
}

/** Format editor.getJSON() or an editor instance for renderPdf. Throws on unsupported nodes and marks. */
export function prepareTiptap(source: TiptapSource, options?: TiptapOptions): PreparedTiptap;
/** Render in a browser worker and download only if the printed content is still current. */
export function downloadTiptapPdf(source: TiptapSource, options?: TiptapDownloadOptions): Promise<BrowserRenderResult>;

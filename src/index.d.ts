// SPDX-License-Identifier: MIT
import type { Buffer } from 'node:buffer';
import type { BatchOptions, BatchRecordReport } from './batch.js';
export type { BatchOptions, BatchRecordReport, MissingGlyph } from './batch.js';

export interface RenderOptions {
  html: string;
  css?: string;
  /** Default true: prepend the package's Inter body rule. False passes CSS unchanged. */
  defaultStyles?: boolean;
  /** Font bytes use intrinsic family names. Named TTF/OTF files also support CSS @font-face URL aliases. */
  fonts?: readonly (Uint8Array | { readonly name: string; readonly data: Uint8Array })[];
  /** Relative asset names; reference them as assets/name.svg in HTML/CSS. */
  assets?: Readonly<Record<string, Uint8Array>>;
  /** 0 disables previews (default); otherwise 36–300 DPI. */
  previewDpi?: number;
  /** Includes queue wait and initial engine loading. Default: 30000 ms. */
  timeoutMs?: number;
  /** Reject documents larger than this. Default: 1000. */
  maxPages?: number;
  /** Default false: missing glyphs reject the job instead of silently emitting them. */
  allowMissingGlyphs?: boolean;
  signal?: AbortSignal;
  /** Default: worker. Process starts a fresh Node child and waits for its exit. */
  isolation?: 'worker' | 'process';
}

export interface RenderResult {
  pdf: Buffer;
  previews: Buffer[];
  pages: number;
  missingGlyphs: number;
  engineVersion: string;
}

export class FullbleedError extends Error {
  readonly code: string;
  /** Exit status for a failed worker exit or a closed render process. Zero is possible if no reply arrived. */
  readonly exitCode?: number | null;
  /** Only provided for child processes. */
  readonly signal?: NodeJS.Signals | null;
  constructor(code: string, message: string, options?: ErrorOptions);
}
export function renderPdf(options: RenderOptions): Promise<RenderResult>;

export interface FileOptions {
  /** Directory containing the HTML and all referenced files. Defaults to the HTML file's directory. */
  assetRoot?: string;
  /** Additional CSS file, relative to the working directory, applied after the document styles. */
  cssFile?: string;
  signal?: AbortSignal;
}
export type RenderFileOptions = FileOptions & Omit<RenderOptions, 'html' | 'css' | 'assets' | 'fonts'>;
export type PreparedFile = Required<Pick<RenderOptions, 'html' | 'css' | 'assets' | 'fonts'>>;
/** Read a trusted local HTML file and its referenced print styles, images and fonts into memory. */
export function prepareFile(file: string, options?: FileOptions): Promise<PreparedFile>;
/** Render trusted local HTML, resolving linked files inside the asset root. Node.js only. */
export function renderFile(file: string, options?: RenderFileOptions): Promise<RenderResult>;

export type { TableCell, TableColumn, TableOptions } from 'fullbleed/table';
export type TableRenderOptions<Row> = import('fullbleed/table').TableOptions<Row>
  & Omit<RenderOptions, 'html' | 'defaultStyles' | 'css'>;
/** Print explicitly selected fields or a matrix with column headings. */
export function renderTablePdf<Row extends object>(rows: readonly Row[], options: TableRenderOptions<Row>): Promise<RenderResult>;

export interface BatchRenderOptions extends RenderOptions, BatchOptions {}
export interface BatchRenderResult extends RenderResult {
  /** Input order, with page ranges in the combined PDF. missingGlyphs totals distinct code points across records. */
  records: BatchRecordReport[];
}
/** Compile once per request; HTML, CSS and record keys/values share the 4,000,000 UTF-8 byte limit. */
export function renderPdfBatch(options: BatchRenderOptions): Promise<BatchRenderResult>;
export interface RenderQueueOptions {
  /** Require every job to use this mode. Omit to accept each job's choice (worker by default). */
  isolation?: RenderOptions['isolation'];
  /** Maximum simultaneous renders in this queue. Default: 1. */
  concurrency?: number;
  /** Maximum waiting requests, excluding active renders. Default: 16; 0 rejects instead of waiting. */
  maxQueue?: number;
}
export interface RenderQueue {
  /** Undefined when the caller can choose a mode per job. */
  readonly isolation: RenderOptions['isolation'];
  /** Project rows at submission, using the same admission limits and deadline as HTML and batch jobs. */
  renderTablePdf<Row extends object>(rows: readonly Row[], options: TableRenderOptions<Row>): Promise<RenderResult>;
  /** Render in FIFO start order, or reject with QUEUE_FULL/QUEUE_CLOSED. Inputs are copied at admission. */
  renderPdf(options: RenderOptions): Promise<RenderResult>;
  /** Shares FIFO admission, concurrency, deadlines and cleanup with ordinary renders. */
  renderPdfBatch(options: BatchRenderOptions): Promise<BatchRenderResult>;
  /** Stop admission, cancel accepted jobs and await worker/process cleanup. Idempotent. */
  close(): Promise<void>;
  readonly concurrency: number;
  readonly maxQueue: number;
  readonly activeCount: number;
  readonly pendingCount: number;
  readonly closed: boolean;
}
export function createRenderQueue(options?: RenderQueueOptions): RenderQueue;
export const engineVersion: string;
export const version: string;

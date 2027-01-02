// SPDX-License-Identifier: MIT
import type { ButtonHTMLAttributes, ReactElement, ReactNode, RefObject } from 'react';
import type { BrowserRenderOptions, BrowserRenderResult, FullbleedError } from './browser.js';

type Target = RefObject<HTMLElement | null>;
type PrintOptions = Omit<BrowserRenderOptions, 'html' | 'signal' | 'css'>;
export interface PdfOptions extends PrintOptions {
  /** Same-origin folder from fullbleed-browser-assets. Defaults to /fullbleed/. */
  assetBaseUrl?: string | URL;
  /** Simple name ending in .pdf. Defaults to document.pdf. */
  fileName?: string;
  /** Print CSS, applied after any copied rules. */
  css?: string;
  /** Include selected computed styles from the mounted element. Defaults to false. */
  copyStyles?: boolean;
  /** Include canvas pixels as inline PNGs from a mounted element. Defaults to false. */
  copyCanvas?: boolean;
  /** Print current values of controls marked data-fullbleed-value as text. Defaults to false. */
  copyFormValues?: boolean;
  /** Compile the bundled Tailwind theme on the selected markup before printing. */
  tailwind?: boolean;
}
export interface PdfController {
  loading: boolean;
  error: FullbleedError | null;
  /** Result of the current render, or null on cancellation, error or replacement. */
  render(): Promise<BrowserRenderResult | null>;
  /** Same as render, also starting a file download on success. */
  download(): Promise<BrowserRenderResult | null>;
  cancel(): void;
}
export function usePdf(targetRef: Target, options?: PdfOptions): PdfController;
export interface PdfDownloadButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'dangerouslySetInnerHTML'>,
  Pick<PdfOptions, 'css' | 'copyStyles' | 'copyCanvas' | 'copyFormValues' | 'assetBaseUrl' | 'fileName' | 'tailwind'> {
  targetRef: Target;
  options?: PrintOptions;
  pending?: ReactNode;
}
/** Download static markup from a mounted HTML element, with separate print CSS. */
export function PdfDownloadButton(props: PdfDownloadButtonProps): ReactElement;

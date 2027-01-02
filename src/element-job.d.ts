// SPDX-License-Identifier: MIT
import type { BrowserRenderOptions, BrowserRenderResult, ElementOptions } from './browser.js';

type Options = Omit<BrowserRenderOptions, 'html' | 'signal'> & ElementOptions;
interface Snapshot {
  element: HTMLElement;
  html: string;
  fileName: string;
  assetBaseUrl: string;
  options: Omit<Options, 'copyStyles' | 'copyCanvas' | 'copyFormValues'>;
}
export function snapshot(element: HTMLElement, options: Options & {
  fileName?: string;
  assetBaseUrl?: string | URL;
}): Snapshot;
export function unchanged(before: Snapshot, after: Snapshot): boolean;
export const tools: {
  filename(name: string): string;
  download(result: BrowserRenderResult, name: string): void;
};

// SPDX-License-Identifier: MIT
import type { Plugin } from 'vite';

export interface FullbleedViteOptions {
  /** Directory under the site's base URL. Defaults to "fullbleed". */
  directory?: string;
}

/** Serve Fullbleed's browser runtime in Vite and emit it in the production client build. */
export function fullbleed(options?: FullbleedViteOptions): Plugin;

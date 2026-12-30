// SPDX-License-Identifier: MIT
export interface MarkdownOptions {
  /** Default A4. An explicit @page rule in css can override this. */
  paper?: 'A4' | 'Letter';
  /** Default field. */
  theme?: 'field' | 'studio' | 'ink';
  /** Print rules appended after the theme. */
  css?: string;
  /** Body font, with a .ttf or .otf filename. */
  font?: { readonly name: string; readonly data: Uint8Array };
  /** Map Markdown image names such as "plots/sales.png" to local PNG or JPEG bytes. */
  images?: Readonly<Record<string, Uint8Array>>;
}

export interface PreparedMarkdown {
  /** Pass directly to renderPdf, or spread into your render options. */
  document: {
    html: string;
    css: string;
    defaultStyles: false;
    fonts: { name: string; data: Uint8Array }[];
    assets: Record<string, Uint8Array>;
  };
  /** Image references rendered as text because no supplied file matched. */
  skippedImages: number;
}

/** Convert Markdown to a print document synchronously. Reads no files or URLs.
 * Raw HTML prints as text. Supplied font and image bytes are shared with the result. */
export function prepareMarkdown(source: string, options?: MarkdownOptions): PreparedMarkdown;

/** As prepareMarkdown, with inline $...$, display $$...$$ and math fences.
 * Loads the bundled TeX converter on demand. Equations print as vector paths.
 * Rejects on unsupported commands and oversized expressions. */
export function prepareMarkdownWithMath(source: string, options?: MarkdownOptions): Promise<PreparedMarkdown>;

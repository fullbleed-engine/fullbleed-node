// SPDX-License-Identifier: MIT
/** Compile the bundled Tailwind theme for just this document. Pass the returned html and css together. */
export function prepareTailwind<T extends { html: string; css?: string }>(
  document: T,
): Promise<Omit<T, 'html' | 'css'> & { html: string; css: string }>;

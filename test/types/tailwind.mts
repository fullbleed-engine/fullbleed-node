// SPDX-License-Identifier: MIT
import { renderPdf } from 'fullbleed';
import { prepareTailwind } from 'fullbleed/tailwind';
import { renderReactPdf } from 'fullbleed/react/server';
import { createElement } from 'react';
const input = await prepareTailwind({ html: '<p class="underline">Text</p>', previewDpi: 72, isolation: 'process' } as const);
input.css.toUpperCase();
await renderPdf(input);
await renderReactPdf(createElement('p'), { tailwind: true });
// @ts-expect-error boolean option
await renderReactPdf(createElement('p'), { tailwind: 'true' });
// @ts-expect-error missing markup
await prepareTailwind({ css: 'p {}' });

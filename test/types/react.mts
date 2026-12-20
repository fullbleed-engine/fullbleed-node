// SPDX-License-Identifier: MIT
import { createElement, createRef } from 'react';
import { prepareReact, renderReactPdf } from 'fullbleed/react/server';
import { PdfDownloadButton, usePdf } from 'fullbleed/react';
import { createRenderQueue, type RenderResult } from 'fullbleed';

const targetRef = createRef<HTMLDivElement>();
const button = createElement(PdfDownloadButton, { targetRef, css: 'p {}', fileName: 'report.pdf', options: { maxPages: 1 } });
const input = prepareReact(button, { isolation: 'process' });
const queued: Promise<RenderResult> = createRenderQueue().renderPdf(input);
const output: Promise<RenderResult> = renderReactPdf(createElement('p', null, 'Test'));
// @ts-expect-error Pass an element instead of HTML text
prepareReact('hello');
// @ts-expect-error No second source for markup
renderReactPdf(button, { html: 'wrong' });
const { cancel, render, download, error } = usePdf(targetRef, { previewDpi: 144 });
error?.code;
const pages: number | undefined = (await render())?.pages;
await download();
cancel();

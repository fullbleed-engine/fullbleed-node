// SPDX-License-Identifier: MIT
import { Directive, ElementRef, inject, input, output, signal, type OnDestroy } from '@angular/core';
import { createRenderer, FullbleedError, type BrowserRenderOptions, type BrowserRenderResult } from 'fullbleed/browser';
import { snapshot, tools, unchanged } from '../src/element-job.js';

export interface FullbleedOptions extends Omit<BrowserRenderOptions, 'html' | 'signal'> {
  /** Same-origin directory. Defaults to fullbleed/ under the application's base href. */
  assetBaseUrl?: string | URL;
  /** Simple PDF name. Defaults to document.pdf. */
  fileName?: string;
  /** Copy selected computed styles before applying print CSS. Defaults to false. */
  copyStyles?: boolean;
  /** Include canvas pixels as inline PNGs from a mounted element. Defaults to false. */
  copyCanvas?: boolean;
  /** Print current values of controls marked data-fullbleed-value as text. Defaults to false. */
  copyFormValues?: boolean;
}

/** Print a mounted element from a button. No DOM or worker access during SSR. */
@Directive({
  selector: 'button[fullbleedDownload]',
  standalone: true,
  exportAs: 'fullbleedDownload',
  host: {
    '(click)': 'onClick($event)',
    '[attr.aria-busy]': 'loading() ? "true" : null',
  },
})
export class FullbleedDownload implements OnDestroy {
  readonly fullbleedDownload = input.required<HTMLElement>();
  readonly fullbleedOptions = input<FullbleedOptions>({});
  readonly fullbleedReady = output<BrowserRenderResult>();
  readonly fullbleedError = output<FullbleedError>();

  private readonly host = inject<ElementRef<HTMLButtonElement>>(ElementRef);
  private readonly pending = signal(false);
  private readonly failure = signal<FullbleedError | null>(null);
  readonly loading = this.pending.asReadonly();
  readonly error = this.failure.asReadonly();
  private active: AbortController | null = null;
  private destroyed = false;

  protected onClick(event: MouseEvent): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    void this.download();
  }

  private capture() {
    const options = this.fullbleedOptions();
    const assetBaseUrl = options.assetBaseUrl ?? new URL('fullbleed/', this.host.nativeElement.ownerDocument.baseURI);
    return snapshot(this.fullbleedDownload(), { ...options, assetBaseUrl });
  }

  /** Ignore repeated clicks until the current download finishes or is cancelled. */
  async download(): Promise<BrowserRenderResult | null> {
    if (this.active || this.destroyed) return null;
    const job = this.active = new AbortController();
    this.pending.set(true);
    this.failure.set(null);
    try {
      const before = this.capture();
      tools.filename(before.fileName);
      const renderer = createRenderer({ assetBaseUrl: before.assetBaseUrl });
      const result = await renderer.renderPdf({ ...before.options, html: before.html, signal: job.signal });
      if (this.active !== job) return null;
      if (!before.element.isConnected || !unchanged(before, this.capture())) {
        throw new FullbleedError('DOCUMENT_CHANGED', 'The document changed. Try again to print the latest version.');
      }
      tools.download(result, before.fileName);
      if (this.active === job) this.fullbleedReady.emit(result);
      return result;
    } catch (cause) {
      if (this.active === job) {
        const error = cause instanceof FullbleedError ? cause :
          new FullbleedError('RENDER_FAILED', 'Could not generate the PDF.', { cause });
        this.failure.set(error);
        this.fullbleedError.emit(error);
      }
      return null;
    } finally {
      if (this.active === job) {
        this.active = null;
        this.pending.set(false);
      }
    }
  }

  cancel(): void {
    const current = this.active;
    this.active = null;
    this.pending.set(false);
    current?.abort();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.cancel();
  }
}

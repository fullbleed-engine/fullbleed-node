// SPDX-License-Identifier: MIT
import { Component, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FullbleedDownload, type FullbleedOptions } from 'fullbleed/angular';

@Component({
  selector: 'test-app',
  imports: [FullbleedDownload],
  template: `
    <form>
      <article #invoice>
        <h1 style="color:#215287">{{ title() }}</h1>
        <canvas width="84" height="14"></canvas>
        <p>Paid in full</p><p><input data-fullbleed-value value="Draft"></p><p data-fullbleed-skip>Private note</p>
      </article>
      @if (visible()) {
        <button #pdf="fullbleedDownload" [fullbleedDownload]="invoice"
          [fullbleedOptions]="options()" [attr.data-pdf-name]="options().fileName"
          (fullbleedReady)="result.set('pages ' + $event.pages)"
          (fullbleedError)="result.set($event.code)">Save</button>
        <button type="button" (click)="pdf.cancel()">Cancel</button>
        <output>{{ pdf.error()?.message }}</output>
      }
    </form>
    <button (click)="title.set('Invoice 53')">Edit</button>
    <button (click)="visible.set(!visible())">Toggle</button>
    <button (click)="rename('../bad.pdf')">Bad name</button>
    <button (click)="rename('receipt.pdf')">Fix name</button>
    <span>{{ result() }}</span>
  `,
})
class App {
  readonly result = signal('');
  readonly title = signal('Invoice 52');
  readonly visible = signal(true);
  readonly options = signal<FullbleedOptions>({
    fileName: 'order.pdf', copyStyles: true, copyCanvas: true, copyFormValues: true, css: '@page { size: 4in 6in; margin: 0.25in }',
  });
  rename(fileName: string) { this.options.update(current => ({ ...current, fileName })); }
}
bootstrapApplication(App).catch(error => { throw error; });

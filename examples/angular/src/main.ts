// SPDX-License-Identifier: MIT
import { Component, computed, signal } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FullbleedDownload, type FullbleedOptions } from 'fullbleed/angular';
import printCss from './pass.css';
import flower from './bloom.svg';

@Component({
  selector: 'pass-app',
  imports: [FullbleedDownload],
  templateUrl: './app.html',
})
class PassApp {
  readonly sessions = [
    { name: 'Botanical inks', date: 'Sat, 15 May', time: '10:30 AM', id: '01' },
    { name: 'Garden prints', date: 'Sun, 16 May', time: '1:00 PM', id: '02' },
    { name: 'Wild pigments', date: 'Sat, 22 May', time: '2:30 PM', id: '03' },
  ];
  readonly guest = signal('Morgan Ellis');
  // Budget a full em for wide capitals. Leave a little space for side bearings.
  readonly nameSize = computed(() => {
    const width = Array.from(this.guest().trim()).reduce((em, ch) =>
      em + (/[a-vxyz0-9 ]/.test(ch) ? 0.65 : 1.05), 0);
    return Math.min(26, Math.floor(330 / Math.max(1, width)));
  });
  readonly slot = signal(0);
  readonly session = computed(() => this.sessions[this.slot()]);
  readonly saved = signal(false);
  readonly art = 'data:image/svg+xml;base64,' + btoa(flower);
  readonly options = computed<FullbleedOptions>(() => ({
    fileName: 'fieldwork-' + this.session().id + '.pdf',
    css: printCss,
  }));
}

bootstrapApplication(PassApp).catch(error => console.error(error));

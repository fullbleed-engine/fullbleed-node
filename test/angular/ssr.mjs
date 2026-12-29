// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import '@angular/compiler';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { renderApplication } from '@angular/platform-server';
import { FullbleedDownload } from 'fullbleed/angular';

class App {}
Component({
  selector: 'test-app',
  imports: [FullbleedDownload],
  template: '<article #item>Server order</article><button [fullbleedDownload]="item">Save</button>',
})(App);
const result = await renderApplication(context => bootstrapApplication(App, {}, context), {
  document: '<!doctype html><html><body><test-app></test-app></body></html>',
  url: 'https://example.org/shop/', allowedHosts: ['example.org'],
});
assert.match(result, /Server order/);
assert.match(result, /<button[^>]*>Save<\/button>/);
assert(!result.includes('aria-busy="true"'));

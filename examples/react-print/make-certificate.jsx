// SPDX-License-Identifier: MIT
import { writeFile } from 'node:fs/promises';
import { renderReactPdf } from 'fullbleed/react/server';
import { Certificate, certificate, paper } from './Certificate.jsx';

const person = process.argv[2] ?? certificate.person;
const result = await renderReactPdf(<Certificate {...certificate} person={person} />, {
  tailwind: true,
  css: paper,
  maxPages: 1,
});
await writeFile('certificate.pdf', result.pdf, { flag: 'wx' });
console.log('certificate.pdf', result.pages, 'page');

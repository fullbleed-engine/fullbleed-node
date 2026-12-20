// SPDX-License-Identifier: MIT
import { writeFile } from 'node:fs/promises';
import { renderReactPdf } from 'fullbleed/react/server';
import { Ticket, sample } from './Ticket.jsx';
import css from './ticket.css';

const guest = process.argv[2] ?? sample.guest;
const { pdf, pages } = await renderReactPdf(<Ticket {...sample} guest={guest} />, { css, maxPages: 1 });
await writeFile('ticket.pdf', pdf, { flag: 'wx' });
console.log('ticket.pdf', pages, 'page');

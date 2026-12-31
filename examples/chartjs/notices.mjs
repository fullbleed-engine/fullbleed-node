// SPDX-License-Identifier: MIT
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// The Fullbleed distribution also exposes the font and worker licenses via getNoticesUrl().
const entries = ['LICENSE', 'node_modules/chart.js/LICENSE.md', 'node_modules/@kurkle/color/LICENSE'];
const text = await Promise.all(entries.map(async file => file + '\n\n' + await readFile(file, 'utf8')));
await mkdir('public', { recursive: true });
await writeFile('public/licenses.txt', text.join('\n\n'));

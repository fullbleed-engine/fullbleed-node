// SPDX-License-Identifier: MIT
import { readFile, stat, writeFile } from 'node:fs/promises';
import { renderPdf } from 'fullbleed';
import { byteLimit, parse, renderOptions, ResumeError } from './theme.mjs';

const [source = 'resume.json', destination = 'resume.pdf', ...extra] = process.argv.slice(2);
try {
  if (extra.length || !/\.pdf$/i.test(destination)) throw new ResumeError('Use node render.mjs [resume.json] [new.pdf]');
  const info = await stat(source);
  if (!info.isFile() || info.size > byteLimit) throw new ResumeError('Choose a JSON file up to 128 KiB.');
  const resume = parse(new TextDecoder('utf-8', { fatal:true }).decode(await readFile(source)));
  const options = JSON.parse(await readFile('settings.json', 'utf8'));
  const output = await renderPdf({ ...renderOptions(resume, options), isolation: 'process' });
  await writeFile(destination, output.pdf, { flag: 'wx' });
  console.log('Saved ' + output.pages + (output.pages === 1 ? ' page.' : ' pages.'));
} catch (error) {
  const message = {
    EEXIST: 'Choose a new PDF filename. The existing file was left intact.',
    ENOENT: 'Check the input name, settings.json and the output directory.',
    PAGE_LIMIT: 'Shorten the résumé to 12 pages or fewer.',
    MISSING_GLYPHS: 'The bundled fonts do not cover this text. Add a matching font to render.mjs.',
  }[error.code];
  console.error(error instanceof ResumeError ? error.message : message ||
    'Could not export. Check UTF-8 encoding, settings.json and write permissions.');
  process.exitCode = 1;
}

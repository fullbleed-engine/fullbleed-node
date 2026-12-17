// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { documentHtml } from '../examples/markdown/document.mjs';
import { stylesheet } from '../examples/markdown/print.js';

// Resolve from the temporary project populated by npm ci, even when the action
// is invoked locally inside another Node project.
const require = createRequire(resolve('package.json'));
const { renderPdf, FullbleedError } = require('fullbleed');
const MarkdownIt = require('markdown-it');
const workspace = realpathSync(process.env.GITHUB_WORKSPACE);
const input = name => process.env['PDF_' + name] || '';
class InputError extends Error {}

// The returned PDF path is also an upload-artifact pattern and a workflow
// output. Reject globs, control characters, drive prefixes and hidden paths.
function relative(name, extension) {
  const path = name.replace(/^\.\//, '');
  if (!extension.test(path) || path.split('/').some(part =>
    !/^[\p{L}\p{N}_-][\p{L}\p{M}\p{N} _.-]*$/u.test(part) || /[. ]$/.test(part)
    || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(part))) {
    throw new InputError('Check the path and file extension. Use relative paths with forward slashes.');
  }
  return path;
}

function file(name, create = false) {
  const parts = name.split('/');
  const leaf = parts.pop();
  let dir = workspace;
  for (const part of parts) {
    dir = join(dir, part);
    let info = lstatSync(dir, { throwIfNoEntry: false });
    if (!info && create) {
      mkdirSync(dir);
      info = lstatSync(dir);
    }
    if (!info?.isDirectory()) throw new InputError('Missing folder or symlink in a file path.');
  }
  return join(dir, leaf);
}

function read(name, limit) {
  const path = file(name);
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info?.isFile()) throw new InputError('Expected a regular file in the workspace.');
  if (info.size > limit) throw new InputError('Source or asset byte limit exceeded.');
  return readFileSync(path);
}

const text = name => new TextDecoder('utf-8', { fatal: true }).decode(read(name, 4_000_000));

async function main() {
  const source = relative(input('SOURCE'), /\.(md|markdown|html?)$/i);
  const output = relative(input('OUTPUT'), /\.pdf$/i);
  const markdown = /\.(md|markdown)$/i.test(source);
  const paper = input('PAPER');
  const theme = input('THEME');
  const maxPages = Number(input('MAX_PAGES'));
  if (!['A4', 'Letter'].includes(paper)) throw new InputError('Choose A4 or Letter.');
  if (!['field', 'studio', 'ink'].includes(theme)) throw new InputError('Choose field, studio or ink.');
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 1000) {
    throw new InputError('max-pages must be an integer from 1 to 1000.');
  }
  const content = text(source);
  const custom = input('CSS') ? text(relative(input('CSS'), /\.css$/i)) : '';
  const folder = source.slice(0, source.lastIndexOf('/') + 1);
  const pictures = input('IMAGES').split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((s, i) => {
    const name = relative(s, /\.(png|jpe?g)$/i);
    const path = markdown ? 'images/' + i + (/\.png$/i.test(name) ? '.png' : '.jpg') : name;
    return { name, path };
  });
  const { html, used, skipped } = markdown ? documentHtml(MarkdownIt, content, pictures)
    : { html: content, used: pictures.map(p => p.path), skipped: 0 };
  const assets = Object.create(null);
  let remaining = 64 * 1024 * 1024;
  const wanted = new Set(used);
  for (const { name, path } of pictures) {
    if (!wanted.has(path)) continue;
    assets[path] = read(folder + name, remaining);
    remaining -= assets[path].length;
  }
  const font = input('FONT') ? relative(input('FONT'), /\.(ttf|otf)$/i) : '';
  const face = font && (/\.otf$/i.test(font) ? 'body.otf' : 'body.ttf');
  const fonts = face ? [{ name: face, data: read(font, remaining) }] : [];
  const css = markdown ? stylesheet(theme, paper, face, custom)
    : '@page { size: ' + paper + '; }\n'
      + (face ? '@font-face { font-family: LocalBody; src: url("assets/' + face + '") }\nbody { font-family: LocalBody }\n' : '')
      + custom;
  const result = await renderPdf({
    html, css, fonts, assets, defaultStyles: !markdown, maxPages,
    isolation: 'process', timeoutMs: 90_000,
  });
  writeFileSync(file(output, true), result.pdf, { flag: 'wx' });
  const sha256 = createHash('sha256').update(result.pdf).digest('hex');
  appendFileSync(process.env.GITHUB_OUTPUT,
    'pdf=' + output + '\npages=' + result.pages + '\nsha256=' + sha256 + '\nskipped-images=' + skipped + '\n');
  console.log('Rendered', result.pages, 'page(s) with Fullbleed', result.engineVersion, 'SHA-256', sha256);
  if (skipped) console.warn('::warning::Markdown images printed as labels (remote or missing attachment): ' + skipped);
}

main().catch(error => {
  // Keep document data, file names and renderer output out of the command stream.
  if (error instanceof InputError) console.error(error.message);
  else if (error instanceof FullbleedError) console.error('Fullbleed render failed:', error.code);
  else if (error.code === 'EEXIST') console.error('Refusing to overwrite an existing file.');
  else console.error('Could not read UTF-8 input or save the PDF.');
  process.exitCode = 1;
});

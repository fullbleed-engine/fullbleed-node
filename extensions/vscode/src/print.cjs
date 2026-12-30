// SPDX-License-Identifier: MIT
'use strict';
const { prepareHtml } = require('./html.cjs');
const { posix } = require('node:path');
const { prepareMarkdown } = require('fullbleed/markdown');
const { createRenderQueue } = require('fullbleed');

const maxFileBytes = 20 * 1024 * 1024;
const maxPages = 50;
const themes = ['field', 'studio', 'ink'];
const papers = ['A4', 'Letter'];

function layout(theme, paper) {
  if (!themes.includes(theme) || !papers.includes(paper)) throw new Error('Choose a print theme and paper size.');
  return { theme, paper };
}

function plainText(text) {
  if (!text.trim()) throw new Error('Start writing Markdown to see the printed pages.');
  if (Buffer.byteLength(text) > 200 * 1024) throw new Error('Use up to 200 KiB of Markdown per document.');
  return text;
}

// Match the render queue's cancellation contract during preprocessing too.
function cancelled() {
  return Object.assign(new Error('Printing was cancelled.'), { code: 'ABORTED' });
}

// Keep TeX parsing out of the extension host. Only the selected assets and
// already-checked print settings cross this boundary. Never detach a preview's
// buffers, as an edit may need them again.
function typeset(source, settings, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) throw cancelled();
    const { Worker } = require('node:worker_threads');
    const worker = new Worker(require.resolve('./math-worker.cjs'), {
      workerData: { source, settings }, execArgv: [],
    });
    const timer = setTimeout(() => finish(new Error(
      'Typesetting took longer than 15 seconds. Simplify the equations or turn off TeX math.'
    )), 15000);
    let done = false;
    function abort() { finish(cancelled()); }
    function finish(error, value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      void worker.terminate();
      if (error) reject(error);
      else resolve(value);
    }
    signal?.addEventListener('abort', abort, { once: true });
    worker.once('message', ({ error, value }) => finish(error ? new Error(error) : null, value));
    worker.once('error', finish);
    worker.once('exit', () => finish(new Error('Typesetting stopped. Try the preview again.')));
  });
}

function prepare(source, options, signal) {
  if (options.language === 'html') return prepareHtml(source, options);
  const { theme, paper } = layout(options.theme, options.paper);
  const { css = '', font, images = {} } = options;
  if (typeof css !== 'string' || Buffer.byteLength(css) > 32 * 1024) {
    throw new Error('Use up to 32 KiB in the Fullbleed print CSS setting.');
  }
  const settings = { theme, paper, css, font, images };
  const text = plainText(source);
  return options.math === true ? typeset(text, settings, signal) : prepareMarkdown(text, settings);
}

// Filenames originate exclusively in the file picker. Document markup never decides
// which files are opened. Keep subfolders for references like ./plots/june.png.
function imageName(source, file) {
  let path = posix.basename(file.path);
  if (source.scheme !== 'untitled' && source.scheme === file.scheme && source.authority === file.authority) {
    const rel = posix.relative(posix.dirname(source.path), file.path);
    if (rel && !rel.startsWith('../') && !posix.isAbsolute(rel)) path = rel;
  }
  if (!/\.(?:png|jpe?g)$/i.test(path) || /[\\:\0?#]/.test(path)) {
    throw new Error('Choose PNG or JPEG files with simple names.');
  }
  return path;
}

async function selectAssets(fs, current, source, files, kind) {
  // Commit only a complete selection. A bad file leaves the old assets intact.
  const next = { images: { ...current.images }, font: current.font };
  if (kind === 'font' && files.length !== 1) throw new Error('Choose one TTF or OTF font.');
  const names = new Set();
  const total = () => Object.values(next.images).reduce((size, bytes) => size + bytes.byteLength,
    next.font?.data.byteLength ?? 0);
  for (const uri of files) {
    const name = kind === 'font' ? posix.basename(uri.path) : imageName(source, uri);
    if (kind === 'font' && !/\.(ttf|otf)$/i.test(name)) throw new Error('Choose a TTF or OTF font.');
    if (names.has(name)) throw new Error('The selection has two files with the same name.');
    names.add(name);
    if (kind === 'font') next.font = undefined;
    else delete next.images[name];
    if (kind === 'images' && Object.keys(next.images).length >= 12) {
      throw new Error('Include up to 12 images per preview.');
    }
    const available = maxFileBytes - total();
    if ((await fs.stat(uri)).size > available) throw new Error('Use up to 20 MiB of images and fonts.');
    const data = await fs.readFile(uri);
    if (!data.byteLength || data.byteLength > available) throw new Error('Choose nonempty files totaling up to 20 MiB.');
    if (kind === 'font') next.font = { name, data };
    else next.images[name] = data;
  }
  return next;
}

function printer() {
  const shutdown = new AbortController();
  const queue = createRenderQueue({ concurrency: 1, maxQueue: 4 });
  return {
    dispose() {
      shutdown.abort();
      return queue.close();
    },
    async render(source, options, signal, preview) {
      signal = signal ? AbortSignal.any([signal, shutdown.signal]) : shutdown.signal;
      const { document, skippedImages } = await prepare(source, options, signal);
      if (signal.aborted) throw cancelled();
      const result = await queue.renderPdf({
        ...document, signal, maxPages, previewDpi: preview ? 108 : 0, timeoutMs: 60000,
      });
      return { ...result, skippedImages };
    },
  };
}

function fileName(name) {
  return (posix.basename(name).replace(/\.(?:markdown|mdown|mdx?|mkd|html?)$/i, '') || 'document') + '.pdf';
}

function errorText(error) {
  if (error?.code === 'TIMEOUT') return 'Rendering took longer than a minute. Try a shorter document.';
  if (error?.code === 'QUEUE_FULL') return 'The printer is busy. Try again shortly.';
  if (error?.code === 'MISSING_GLYPHS') return 'Some characters are missing from the fonts. Choose a body font that covers them.';
  return error?.message || 'Fullbleed could not print this document.';
}

module.exports = { layout, prepare, printer, imageName, selectAssets, fileName, errorText, maxPages };

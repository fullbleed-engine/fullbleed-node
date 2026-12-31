// SPDX-License-Identifier: MIT
'use strict';
const { constants } = require('node:fs');
const { lstat, open, realpath } = require('node:fs/promises');
const { dirname, extname, isAbsolute, join, relative, resolve, sep } = require('node:path');
const { FullbleedError, assetLimit, sourceLimit } = require('./render-input.cjs');
const { htmlReferences, cssReferences } = require('../dist/file-parser.cjs');

function inside(root, path) {
  const name = relative(root, path);
  if (!name || name === '..' || name.startsWith('..' + sep) || isAbsolute(name)) {
    throw new Error('A file is outside the asset root. Choose a directory containing the whole project.');
  }
  return name;
}

function localPath(value, from) {
  const reference = value?.trim().split(/[?#]/, 1)[0];
  if (!reference) throw new Error('Expected a relative file path.');
  let path;
  try { path = decodeURIComponent(reference); }
  catch { throw new Error('Invalid percent encoding in a file path. Use %25 for a literal percent sign.'); }
  if (/^\/|[:\\\0-\x1f\x7f]/.test(path)) {
    throw new Error('Use relative file paths with forward slashes. Remote and absolute URLs are disabled.');
  }
  return resolve(dirname(from), path);
}

// Use a trusted, stable project tree. Never enumerate directories or follow
// links in the tree. Keep file identities for the CLI's --force check.
async function readProject(file, { assetRoot, cssFile, signal } = {}) {
  for (const [key, value] of Object.entries({ file, assetRoot, cssFile })) {
    if (key !== 'file' && value === undefined) continue;
    if (typeof value !== 'string' || !value.trim() || value.includes('\0')) throw new Error(`Expected a path for ${key}.`);
  }
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new Error('Expected an AbortSignal.');
  const entry = resolve(file);
  const root = resolve(assetRoot ?? dirname(entry));
  const files = [], loaded = new Map(), registered = new Map();
  const assets = Object.create(null), fonts = [];
  let sourceBytes = 0, assetBytes = 0, references = 0;

  function cancel() {
    if (signal?.aborted) throw new FullbleedError('ABORTED', 'Reading the document was aborted.');
  }
  cancel();
  const directory = await realpath(root).catch(cause => {
    throw new Error('Cannot open the asset root. Choose an existing directory.', { cause });
  });
  if (!(await lstat(directory)).isDirectory()) throw new Error('Expected a directory for the asset root.');
  async function load(path, text) {
    cancel();
    const name = inside(root, path);
    if (loaded.has(path)) return loaded.get(path);
    if (loaded.size >= 256) throw new Error('Use at most 256 files in one document.');
    let target = directory, info;
    for (const part of name.split(sep)) {
      if (/[. ]$|[:\\\x00-\x1f\x7f]/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) {
        throw new Error('Choose portable local filenames.');
      }
      target = join(target, part);
      try {
        info = await lstat(target, { bigint: true });
      } catch (cause) {
        throw new Error(`Cannot read local file: ${name}. Check the path and permissions.`, { cause });
      }
      if (info.isSymbolicLink()) throw new Error(`Links are not allowed inside the asset root: ${name}`);
    }
    if (!info.isFile()) throw new Error(`Expected a regular file: ${name}`);
    inside(directory, await realpath(target));
    const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const stat = await handle.stat({ bigint: true });
      if (!stat.isFile() || stat.dev !== info.dev || stat.ino !== info.ino) throw new Error(`File changed: ${name}`);
      if (stat.size === 0n && !text) throw new Error(`Empty asset: ${name}`);
      if (text && stat.size > sourceLimit - sourceBytes) throw new Error('HTML and stylesheets exceed 4,000,000 bytes.');
      if (!text && stat.size > assetLimit - assetBytes) throw new Error('Fonts and images exceed 64 MiB.');
      const bytes = Buffer.alloc(Number(stat.size));
      let offset = 0;
      while (offset < bytes.length) {
        cancel();
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset);
        if (!bytesRead) throw new Error(`File changed: ${name}`);
        offset += bytesRead;
      }
      if (text) sourceBytes += bytes.length;
      else assetBytes += bytes.length;
      let value = bytes;
      if (text) {
        try { value = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
        catch (cause) { throw new Error(`Expected UTF-8 text: ${name}`, { cause }); }
      }
      files.push(stat);
      loaded.set(path, value);
      return value;
    } finally {
      await handle.close();
    }
  }

  async function asset(path, image) {
    const extension = extname(path).toLowerCase();
    const font = ['.ttf', '.otf'].includes(extension);
    const picture = ['.svg', '.png', '.jpg', '.jpeg'].includes(extension);
    if (!picture && (!font || image)) {
      throw new Error(`Unsupported local asset: ${inside(root, path)}. Use PNG, JPEG, SVG, TTF or OTF.`);
    }
    if (!registered.has(path)) {
      const name = `local-${registered.size + 1}${extension}`;
      const data = await load(path, false);
      if (font) fonts.push({ name, data });
      else assets[name] = data;
      registered.set(path, 'assets/' + name);
    }
    return registered.get(path);
  }

  const active = new Set();
  async function stylesheet(path) {
    if (extname(path).toLowerCase() !== '.css') throw new Error('Local stylesheets must be CSS files.');
    if (active.has(path)) throw new Error(`Circular stylesheet import: ${inside(root, path)}`);
    if (active.size >= 16) throw new Error('Use at most 16 nested stylesheets.');
    active.add(path);
    const result = await rewriteCss(await load(path, true), path);
    active.delete(path);
    return result;
  }

  // Charge each expansion, including repeated imports of an already-read file.
  let expanded = 0;
  function charge(value) {
    expanded += Buffer.byteLength(value);
    if (expanded > sourceLimit) throw new Error('Expanded CSS exceeds 4,000,000 bytes.');
    return value;
  }
  function count() {
    cancel();
    if (++references > 4096) throw new Error('Use at most 4096 references per document.');
  }
  async function rewriteCss(source, path) {
    const parts = [];
    let offset = 0;
    for (const ref of cssReferences(source)) {
      count();
      parts.push(charge(source.slice(offset, ref.start)));
      offset = ref.end;
      if (ref.kind === 'skip') continue;
      const target = localPath(ref.value, path);
      if (ref.kind === 'link') parts.push(await stylesheet(target), charge('\n'));
      else parts.push(charge(`url("${await asset(target, false)}")`));
    }
    parts.push(charge(source.slice(offset)));
    return parts.join('');
  }

  if (!/\.html?$/i.test(entry)) throw new Error('Choose a local .html or .htm file.');
  const source = await load(entry, true);
  const markup = [], styles = [];
  let offset = 0;
  for (const ref of htmlReferences(source)) {
    count();
    markup.push(source.slice(offset, ref.start));
    offset = ref.end;
    switch (ref.kind) {
      case 'image':
        if (/^data:/i.test(ref.value.trim())) markup.push(source.slice(ref.start, ref.end));
        else markup.push(`src="${await asset(localPath(ref.value, entry), true)}"`);
        break;
      case 'inline': {
        const css = await rewriteCss(ref.value, entry);
        markup.push('style="' + css.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '"');
        break;
      }
      case 'style': styles.push(await rewriteCss(ref.value, entry)); break;
      case 'link': styles.push(await stylesheet(localPath(ref.value, entry))); break;
    }
  }
  markup.push(source.slice(offset));
  if (cssFile) styles.push(await stylesheet(resolve(cssFile)));
  cancel();
  const html = markup.join(''), css = styles.join('\n');
  if (Buffer.byteLength(html) + Buffer.byteLength(css) > sourceLimit) throw new Error('Expanded HTML and CSS exceed 4,000,000 bytes.');
  return { files, job: { html, css, assets, fonts } };
}

exports.readProject = async function (file, options) {
  try {
    return await readProject(file, options);
  } catch (cause) {
    if (cause instanceof FullbleedError) throw cause;
    throw new FullbleedError('FILE_INPUT', cause.message, { cause });
  }
};

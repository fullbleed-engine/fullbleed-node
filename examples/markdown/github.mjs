// SPDX-License-Identifier: MIT
// Only an explicit "Open file" may contact GitHub. Never resolve a supplied URL
// against this page, follow redirects or send ambient credentials.
const github = 'https://github.com/';
const raw = 'https://raw.githubusercontent.com/';
export const example = 'fullbleed-engine/fullbleed-node/blob/main/pdf/examples/notes.md';
const invalid = 'Enter owner/repository or a public GitHub link to a .md or .markdown file.';
const oversize = 'Choose a Markdown file up to 200 KiB.';
const maxBytes = 200 * 1024;
const encode = part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29');

export function githubFile(value) {
  return publicFile(value, false);
}

export function githubNotebook(value) {
  return publicFile(value, true);
}

function publicFile(value, notebook) {
  const message = notebook ? 'Enter a public GitHub link to an .ipynb file.' : invalid;
  const source = value.trim();
  if (source.length > 2048 || /[?\\\u0000-\u001f\u007f]/u.test(source)) throw new Error(message);
  const isRaw = source.startsWith(raw);
  const path = source.split('#', 1)[0].replace(/\/$/, '');
  const [owner, repo, ...rest] = (isRaw ? path.slice(raw.length) :
    path.startsWith(github) ? path.slice(github.length) : path).split('/');
  if (!/^[a-z\d][a-z\d-]{0,38}$/i.test(owner) || !repo || !/^[\w.-]{1,100}$/.test(repo)
      || repo === '.' || repo === '..') throw new Error(message);
  if (!rest.length && !isRaw && !notebook) rest.push('blob', 'HEAD', 'README.md');
  if (!isRaw && rest.shift() !== 'blob') throw new Error(message);
  if (rest.length < 2) throw new Error(message);

  const parts = rest.map(segment => {
    let decoded;
    try { decoded = decodeURIComponent(segment); } catch { throw new Error(message); }
    if (!decoded || decoded === '.' || decoded === '..'
        || /[\\/?#\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(decoded)) throw new Error(message);
    return decoded;
  });
  const name = parts.at(-1);
  if (!(notebook ? /\.ipynb$/i : /\.(md|markdown)$/i).test(name)) throw new Error(message);
  const suffix = parts.map(encode).join('/');
  const slug = owner + '/' + repo;
  const version = /^[a-f0-9]{40}$/i.test(parts[0]) ? parts[0].slice(0, 8) : parts[0];
  const handle = slug + '/blob/' + suffix;
  if (handle.length > 2048) throw new Error(message);
  return { handle, url: github + handle, raw: raw + slug + '/' + suffix, name,
    label: slug + ' / ' + parts.slice(1).join('/') + ' @ ' + version };
}

function settings(theme, paper) {
  return { theme: ['field', 'studio', 'ink'].includes(theme) ? theme : 'field',
    paper: paper === 'Letter' ? 'Letter' : 'A4' };
}

// Keep the repository path readable in Markdown. Split the fragment before
// decoding so encoded separators cannot introduce another path or option.
export function fromHash(hash) {
  if (!hash.startsWith('#github=')) return null;
  const [path, ...options] = hash.slice(8).split('&');
  const params = new URLSearchParams(options.join('&'));
  const selection = { file: githubFile(path), ...settings(params.get('theme'), params.get('paper')) };
  if (params.get('diagrams') === 'mermaid') selection.diagrams = true;
  if (params.get('math') === 'tex') selection.math = true;
  if (params.has('section')) {
    const id = params.get('section');
    if (!/^[\p{Letter}\p{Number}_-]{1,250}$/u.test(id)) throw new Error(invalid);
    selection.section = id;
  }
  return selection;
}

export function printLinks(base, file, theme, paper, section, diagrams = false, math = false) {
  const root = new URL('./', base).href;
  const options = new URLSearchParams(settings(theme, paper));
  if (diagrams) options.set('diagrams', 'mermaid');
  if (math) options.set('math', 'tex');
  if (section) options.set('section', section);
  const link = root + '#github=' + file.handle + '&' + options;
  return { link, badge: '[![Print PDF with Fullbleed](' + root + 'print-pdf.svg)](' + link + ')' };
}

async function readBytes(file, signal, limit, tooLarge, missing) {
  const response = await fetch(file.raw, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(response.status === 404
      ? missing
      : 'GitHub could not return this file. Check the public link or open a local copy.');
  }
  const reader = response.body.getReader();
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.length > limit) throw new Error(tooLarge);
      buffer.set(value, length);
      length += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return buffer.subarray(0, length);
}

export function loadNotebook(file, signal, limit) {
  return readBytes(file, signal, limit, 'Choose a notebook up to 8 MiB.',
    'No public notebook found. Check the branch and exact filename.');
}

export async function loadMarkdown(file, signal) {
  const buffer = await readBytes(file, signal, maxBytes, oversize,
    'No public file found. Check the branch and exact filename. For a repository, we look for README.md.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { throw new Error('Choose a UTF-8 Markdown file.'); }
  if (text.includes('\0') || !text.trim()) throw new Error('Choose a non-empty UTF-8 Markdown file.');
  return text;
}

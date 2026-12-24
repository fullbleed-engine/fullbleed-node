// SPDX-License-Identifier: MIT
// Only public notebook paths and print options belong in share links.
export function sharedFile(hash, githubNotebook) {
  if (!hash.startsWith('#github=')) return null;
  const [path, ...args] = hash.slice(8).split('&');
  const file = githubNotebook(path);
  const params = new URLSearchParams(args.join('&'));
  const mode = ['report', 'review', 'source'].includes(params.get('mode')) ? params.get('mode') : 'report';
  const paper = params.get('paper') === 'Letter' ? 'Letter' : 'A4';
  const range = params.get('range') || '';
  if (!/^[0-9, -]{0,120}$/.test(range)) throw new Error('Choose a valid cell range.');
  return { file, mode, paper, range };
}

export function share(base, file, { mode, paper, range }) {
  const root = new URL('./', base);
  const args = new URLSearchParams({ mode, paper });
  if (range) args.set('range', range);
  const link = root.href + '#github=' + file.handle + '&' + args;
  return { link, badge: `[![Print notebook with Fullbleed](${new URL('../print-pdf.svg', root)})](${link})` };
}

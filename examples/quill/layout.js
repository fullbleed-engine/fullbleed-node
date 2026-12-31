// The same print settings run in a browser worker and on the server.
export const layout = /** @type {const} */ ({
  theme: 'studio',
  paper: 'Letter',
  maxPages: 12,
  css: `
    body { font-size: 12pt; }
    h1 { font-size: 42pt; margin: 0 0 6pt; }
    h2 { margin: 16pt 0 6pt; font-size: 16pt; }
    p { margin-bottom: 9pt; }
    blockquote { margin: 15pt 0; }
    .fb-quill p.fb-list { margin-bottom: 8pt; }
  `,
});

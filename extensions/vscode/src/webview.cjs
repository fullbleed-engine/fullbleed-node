// SPDX-License-Identifier: MIT
'use strict';
const { randomBytes } = require('node:crypto');

// All interpolated values come from VS Code or the host. Document contents,
// filenames, CSS and errors never enter this markup.
function html(view, media, join) {
  const file = name => view.asWebviewUri(join(media, name));
  const nonce = randomBytes(24).toString('base64');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${view.cspSource}; img-src data:; script-src 'nonce-${nonce}'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="${file('preview.css')}">
<title>Fullbleed print preview</title>
</head>
<body>
<header>
  <div class="row">
    <label>Theme
      <select id="theme">
        <option value="field">Field</option>
        <option value="studio">Studio</option>
        <option value="ink">Ink</option>
      </select>
    </label>
    <label>Paper
      <select id="paper"><option>A4</option><option>Letter</option></select>
    </label>
    <button id="save" class="primary" disabled>Save PDF…</button>
  </div>
  <div class="row assets">
    <button id="images">+ Images</button>
    <button id="font">+ Body font</button>
    <button id="clear" hidden>Clear files</button>
    <span id="status" role="status">Preparing print preview…</span>
  </div>
  <div id="warning" role="alert" hidden></div>
</header>
<main tabindex="0" aria-label="Printed page. Use Page Up and Page Down to turn pages.">
  <img id="page" hidden alt="">
  <p id="empty">Preparing print preview…</p>
</main>
<footer class="row">
  <button id="previous" aria-label="Previous page" disabled>‹</button>
  <span id="count" aria-live="polite">Page –</span>
  <button id="next" aria-label="Next page" disabled>›</button>
  <select id="zoom" aria-label="Zoom">
    <option value="width">Fit width</option>
    <option value="page">Fit page</option>
    <option value="actual">100%</option>
    <option value="detail">150%</option>
  </select>
</footer>
<script nonce="${nonce}" src="${file('preview.js')}"></script>
</body>
</html>`;
}

module.exports = { html };

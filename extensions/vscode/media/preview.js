// SPDX-License-Identifier: MIT
'use strict';
(() => {
  const host = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  const page = $('page');
  const canvas = page.parentElement;
  let index = 0;
  let pages = 0;
  function send(type, options = {}) { host.postMessage({ type, ...options }); }
  function layout() {
    $('save').disabled = true;
    send('layout', { theme: $('theme').value, paper: $('paper').value });
  }
  function zoom() {
    canvas.dataset.zoom = $('zoom').value;
    if ($('zoom').value === 'detail') page.width = page.naturalWidth * 1.5;
    else page.removeAttribute('width');
    host.setState({ zoom: $('zoom').value });
  }
  for (const type of ['save', 'font', 'images', 'clear', 'stylesheet', 'unlink', 'copy']) {
    $(type).addEventListener('click', () => send(type));
  }
  $('theme').onchange = $('paper').onchange = layout;
  $('math').onchange = () => {
    $('save').disabled = true;
    send('math', { enabled: $('math').checked });
  };
  $('previous').onclick = () => send('page', { index: index - 1 });
  $('next').onclick = () => send('page', { index: index + 1 });
  canvas.onkeydown = e => {
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      $(e.key === 'PageUp' ? 'previous' : 'next').click();
    }
  };
  $('zoom').value = host.getState()?.zoom || 'width';
  $('zoom').onchange = zoom;
  page.onload = zoom;
  window.addEventListener('message', ({ data }) => {
    if (data.type !== 'state') return;
    const html = !!data.isHtml;
    $('styles').hidden = $('copy').hidden = !html;
    $('html-hint').hidden = !html || !!data.stylesheet;
    $('theme-row').hidden = $('paper-row').hidden = $('math-row').hidden = html;
    $('math').checked = !html && data.math === true;
    $('copy').disabled = !!data.images || data.font;
    $('copy').title = $('copy').disabled ? 'Clear images and fonts before sharing source.' :
      'Copy an editable link to the Fullbleed playground';
    $('unlink').hidden = !data.stylesheet;
    $('stylesheet').textContent = data.stylesheet ? 'CSS · ' + data.stylesheet : '+ CSS';
    $('stylesheet').title = data.stylesheet ? 'Change stylesheet (' + data.stylesheet + ')' :
      'Choose an open CSS editor or another stylesheet';
    if (!html) for (const name of ['paper', 'theme']) $(name).value = data[name];
    $('images').textContent = data.images ? '+ Images (' + data.images + ')' : '+ Images';
    $('font').textContent = data.font ? 'Change font' : '+ Body font';
    $('clear').hidden = !(data.images || data.font);
    $('status').textContent = data.status;
    $('warning').textContent = data.warning;
    $('warning').hidden = !data.warning;
    if (data.src) {
      if (index !== data.index) canvas.scrollTo(0, 0);
      index = data.index;
      pages = data.pages;
      page.alt = 'Printed page ' + (index + 1) + ' of ' + pages;
      page.src = data.src;
    } else if (!data.busy) {
      page.removeAttribute('src');
      pages = 0;
    }
    canvas.setAttribute('aria-busy', String(data.busy));
    $('save').disabled = !data.src;
    $('previous').disabled = !data.src || index <= 0;
    $('next').disabled = !data.src || index >= pages - 1;
    $('count').textContent = pages ? 'Page ' + (index + 1) + ' of ' + pages : 'Page –';
    $('empty').textContent = data.status;
    $('empty').hidden = !!pages;
    page.hidden = !pages;
  });
  send('ready');
})();

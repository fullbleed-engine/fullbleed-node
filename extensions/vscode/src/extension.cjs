// SPDX-License-Identifier: MIT
'use strict';
const { posix } = require('node:path');
const { printer, errorText, fileName, layout, selectAssets } = require('./print.cjs');
const { html } = require('./webview.cjs');
const sample = require('./sample.cjs');

function start(vscode, context, engine) {
  const { commands, window, workspace, Uri, ViewColumn } = vscode;
  const media = Uri.joinPath(context.extensionUri, 'media');
  let current;
  let saving = false;

  function defaults(doc) {
    const config = workspace.getConfiguration('fullbleed', doc.uri);
    return {
      ...layout(config.get('theme', 'field'), config.get('paper', 'A4')),
      css: workspace.isTrusted ? config.get('printCss', '') : '',
    };
  }

  function active() {
    const doc = window.activeTextEditor?.document;
    if (doc?.languageId !== 'markdown') throw new Error('Open a Markdown editor first.');
    return doc;
  }

  function guard(handler) {
    return async (...args) => {
      try { return await handler(...args); }
      catch (error) { void window.showErrorMessage(errorText(error)); }
    };
  }

  async function save(doc, preview) {
    if (saving) return;
    saving = true;
    try {
      const version = doc.version;
      const result = preview ? await preview.latest() :
        await engine.render(doc.getText(), defaults(doc), undefined, false);
      if (!result) throw new Error('Wait for a successful preview before saving.');
      const fresh = () => {
        if (doc.isClosed || doc.version !== version || (preview && !preview.matches(result))) {
          throw new Error('The document or layout changed. Check the preview and save again.');
        }
      };
      fresh();
      if (result.skippedImages) {
        const proceed = 'Save with text';
        const answer = await window.showWarningMessage(
          'Unmatched image references (' + result.skippedImages + ') will print as text. ' +
          'Use + Images in the preview to supply files.', { modal: true }, proceed);
        if (answer !== proceed) return;
      }
      fresh();
      const name = fileName(doc.uri.path);
      const destination = await window.showSaveDialog({
        title: 'Save Fullbleed PDF',
        filters: { PDF: ['pdf'] },
        defaultUri: doc.isUntitled ? undefined : Uri.joinPath(doc.uri, '..', name),
      });
      if (!destination) return;
      if (!/\.pdf$/i.test(destination.path) || destination.toString() === doc.uri.toString()) {
        throw new Error('Choose a separate file ending in .pdf.');
      }
      fresh();
      await workspace.fs.writeFile(destination, result.pdf);
      const open = 'Open PDF';
      void window.showInformationMessage('Saved ' + posix.basename(destination.path), open)
        .then(action => { if (action === open) return commands.executeCommand('vscode.open', destination); });
      return { pages: result.pages, skippedImages: result.skippedImages };
    } finally { saving = false; }
  }

  function create(doc) {
    let options = defaults(doc);
    const panel = window.createWebviewPanel('fullbleed.markdownPreview',
      'PDF · ' + posix.basename(doc.uri.path),
      { viewColumn: ViewColumn.Beside, preserveFocus: true },
      { enableScripts: true, localResourceRoots: [media] });
    const view = panel.webview;
    let result, job, timer, controller;
    let status = 'Preparing print preview…';
    let index = 0;
    let closed = false;
    let picking = false;
    let busy = true;

    function post() {
      if (closed) return;
      const skipped = result?.skippedImages;
      void view.postMessage({
        type: 'state', index, status, busy, theme: options.theme, paper: options.paper,
        images: Object.keys(options.images || {}).length, font: !!options.font,
        warning: skipped ? 'Printing ' + skipped + ' unmatched image reference(s) as text. ' +
          'Choose + Images to include local files.' : '',
        pages: result?.pages || 0,
        src: result ? 'data:image/png;base64,' + result.previews[index].toString('base64') : '',
      });
    }

    async function render(signal) {
      try {
        const next = await engine.render(doc.getText(), options, signal, true);
        if (signal.aborted) return;
        result = next;
        index = Math.min(index, result.pages - 1);
        status = 'PDF ready · ' + Math.ceil(result.pdf.byteLength / 1024) + ' KiB';
        return result;
      } catch (error) {
        if (!signal.aborted) status = errorText(error);
      } finally {
        if (!signal.aborted) {
          busy = false;
          post();
        }
      }
    }

    function refresh(debounce = false) {
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      result = job = undefined;
      busy = true;
      status = 'Updating pages…';
      post();
      if (debounce) timer = setTimeout(() => { job = render(controller.signal); }, 350);
      else job = render(controller.signal);
    }

    function latest() {
      if (!job && !closed) refresh();
      return job;
    }

    async function attach(kind) {
      if (picking) return;
      picking = true;
      try {
        const files = await window.showOpenDialog({
          canSelectMany: kind === 'images', canSelectFolders: false, canSelectFiles: true,
          title: kind === 'images' ? 'Add images to this preview' : 'Choose a body font',
          filters: kind === 'images' ? { Images: ['png', 'jpg', 'jpeg'] } : { Fonts: ['ttf', 'otf'] },
        });
        if (!files?.length || closed) return;
        const assets = await selectAssets(workspace.fs, options, doc.uri, files, kind);
        if (!closed) {
          options = { ...options, ...assets };
          refresh();
        }
      } finally { picking = false; }
    }

    const preview = { doc, panel, latest, matches: value => !closed && result === value };
    const subscriptions = [
      view.onDidReceiveMessage(guard(message => {
        if (closed) return;
        switch (message?.type) {
          case 'ready': return post();
          case 'save': return save(doc, preview);
          case 'layout':
            options = { ...options, ...layout(message.theme, message.paper) };
            return refresh();
          case 'page':
            if (Number.isInteger(message.index) && message.index >= 0 && message.index < result?.pages) {
              index = message.index;
              post();
            }
            return;
          case 'clear':
            if (!picking) {
              options = { ...options, images: {}, font: undefined };
              refresh();
            }
            return;
          case 'images':
          case 'font': return attach(message.type);
        }
      })),
      workspace.onDidChangeTextDocument(event => {
        if (event.document === doc && event.contentChanges.length) refresh(true);
      }),
      workspace.onDidChangeConfiguration(guard(event => {
        if (!event.affectsConfiguration('fullbleed', doc.uri)) return;
        const config = defaults(doc);
        for (const key of ['theme', 'paper']) {
          if (event.affectsConfiguration('fullbleed.' + key, doc.uri)) options[key] = config[key];
        }
        options.css = config.css;
        refresh();
      })),
      workspace.onDidCloseTextDocument(closing => { if (closing === doc) panel.dispose(); }),
    ];
    panel.onDidDispose(() => {
      closed = true;
      clearTimeout(timer);
      controller?.abort();
      if (current === preview) current = undefined;
      for (const item of subscriptions) item.dispose();
    });
    view.html = html(view, media, Uri.joinPath);
    return preview;
  }

  async function show() {
    const doc = active();
    if (current?.doc === doc) current.panel.reveal(undefined, true);
    else {
      current?.panel.dispose();
      current = create(doc);
    }
    const result = await current.latest();
    if (result) return { pages: result.pages, skippedImages: result.skippedImages };
  }

  context.subscriptions.push(
    commands.registerCommand('fullbleed.previewMarkdown', guard(show)),
    commands.registerCommand('fullbleed.exportMarkdown', guard(() => {
      const doc = active();
      return save(doc, current?.doc === doc ? current : undefined);
    })),
    commands.registerCommand('fullbleed.sampleMarkdown', guard(async () => {
      const doc = await workspace.openTextDocument({ language: 'markdown', content: sample });
      await window.showTextDocument(doc);
      return show();
    })),
    { dispose() { current?.panel.dispose(); return engine.dispose(); } },
  );
}

function activate(context) {
  start(require('vscode'), context, printer());
}

module.exports = { activate, start };

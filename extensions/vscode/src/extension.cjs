// SPDX-License-Identifier: MIT
'use strict';
const { join, posix } = require('node:path');
const { readFile } = require('node:fs/promises');
const { printer, errorText, fileName, layout, selectAssets } = require('./print.cjs');
const { html } = require('./webview.cjs');
const { playgroundLink, readPlaygroundLink } = require('./html.cjs');
const sample = require('./sample.cjs');
const ticket = require('./ticket.cjs');

function start(vscode, context, engine) {
  const { commands, window, workspace, Uri, ViewColumn } = vscode;
  const media = Uri.joinPath(context.extensionUri, 'media');
  // Pair editors by document identity, never by a guessed filename.
  const pairs = new WeakMap();
  function stylesheet(doc) {
    const sheet = pairs.get(doc);
    return sheet?.isClosed ? undefined : sheet;
  }

  let current;
  let saving = false;

  function defaults(doc) {
    if (doc.languageId === 'html') return { language: 'html', css: stylesheet(doc)?.getText() ?? '' };
    const config = workspace.getConfiguration('fullbleed', doc.uri);
    return {
      ...layout(config.get('theme', 'field'), config.get('paper', 'A4')),
      math: config.get('math', false) === true,
      css: workspace.isTrusted ? config.get('printCss', '') : '',
    };
  }

  function active(language) {
    const doc = window.activeTextEditor?.document;
    if (doc?.languageId !== language) {
      throw new Error(language === 'html' ? 'Open an HTML editor first.' : 'Open a Markdown editor first.');
    }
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
      const linked = stylesheet(doc);
      const revision = linked?.version;
      const result = preview ? await preview.latest() :
        await engine.render(doc.getText(), defaults(doc), undefined, false);
      if (!result) throw new Error('Wait for a successful preview before saving.');
      const fresh = () => {
        if (doc.isClosed || doc.version !== version || stylesheet(doc) !== linked ||
            linked?.version !== revision || (preview && !preview.matches(result))) {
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

  function create(doc, sampleMath) {
    let sheet = stylesheet(doc);
    const isHtml = doc.languageId === 'html';
    const sourceColumn = window.activeTextEditor?.viewColumn ?? ViewColumn.One;
    let options = defaults(doc);
    if (sampleMath) options.math = true;
    const panel = window.createWebviewPanel(isHtml ? 'fullbleed.htmlPreview' : 'fullbleed.markdownPreview',
      'PDF · ' + posix.basename(doc.uri.path),
      { viewColumn: ViewColumn.Beside, preserveFocus: true },
      { enableScripts: true, localResourceRoots: [media] });
    const view = panel.webview;
    let result, job, timer, controller;
    let status = 'Preparing print preview…';
    let index = 0;
    let closed = false;
    let picking = false;
    let copying = false;
    let busy = true;

    function post() {
      if (closed) return;
      const skipped = result?.skippedImages;
      void view.postMessage({
        type: 'state', index, status, busy, theme: options.theme, paper: options.paper,
        isHtml, math: options.math === true, stylesheet: sheet ? posix.basename(sheet.uri.path) : '',
        images: Object.keys(options.images || {}).length, font: !!options.font,
        warning: skipped ? 'Printing ' + skipped + ' unmatched image reference(s) as text. ' +
          'Choose + Images to include local files.' : '',
        pages: result?.pages || 0,
        src: result ? 'data:image/png;base64,' + result.previews[index].toString('base64') : '',
      });
    }

    function snapshot() {
      return isHtml ? { ...options, css: sheet?.getText() ?? '' } : options;
    }

    async function render(signal) {
      try {
        const next = await engine.render(doc.getText(), snapshot(), signal, true);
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

    async function chooseStylesheet() {
      if (!isHtml || picking) return;
      picking = true;
      try {
        const items = workspace.textDocuments
          .filter(item => item.languageId === 'css' && !item.isClosed)
          .map(item => ({
            label: posix.basename(item.uri.path),
            description: item.isUntitled ? 'Unsaved editor' : workspace.asRelativePath(item.uri),
            document: item,
          }));
        items.push({ label: 'Choose a CSS file…' }, { label: 'New print stylesheet', create: true });
        const choice = await window.showQuickPick(items, {
          title: 'Use CSS in this preview', placeHolder: 'Choose an editor to follow, including unsaved changes',
        });
        if (closed || !choice) return;
        let next = choice.document;
        if (choice.create) {
          next = await workspace.openTextDocument({ language: 'css', content: '@page { size: A4; margin: 18mm; }\n' });
        } else if (!next) {
          const files = await window.showOpenDialog({
            title: 'Choose a stylesheet', canSelectMany: false, canSelectFolders: false,
            canSelectFiles: true, filters: { CSS: ['css'] },
          });
          if (closed || !files?.length) return;
          const [file] = files;
          if (!/\.css$/i.test(file.path) || (await workspace.fs.stat(file)).size > 32 * 1024) {
            throw new Error('Choose a CSS file up to 32 KiB.');
          }
          if (closed) return;
          next = await workspace.openTextDocument(file);
        }
        if (closed || next.isClosed) return;
        if (next.languageId !== 'css' || Buffer.byteLength(next.getText()) > 32 * 1024) {
          throw new Error('Choose a CSS editor up to 32 KiB.');
        }
        if (!choice.document) {
          await window.showTextDocument(next, { viewColumn: sourceColumn, preview: false });
        }
        if (closed || next.isClosed) return;
        sheet = next;
        pairs.set(doc, sheet);
        refresh();
      } finally { picking = false; }
    }

    async function copyLink() {
      if (!isHtml || copying || picking) return;
      copying = true;
      try {
        const version = doc.version;
        const linked = sheet;
        const revision = sheet?.version;
        const settings = options;
        const url = playgroundLink(doc.getText(), snapshot());
        const copy = 'Copy link';
        const answer = await window.showWarningMessage(
          'Anyone with the link can read your HTML and CSS, including comments and embedded data.',
          { modal: true, detail: 'Remove private details first. The link may stay in clipboard and browser history.' }, copy);
        if (closed || answer !== copy) return;
        if (doc.version !== version || sheet !== linked || sheet?.version !== revision || settings !== options) {
          throw new Error('The source changed. Review it and copy the link again.');
        }
        await vscode.env.clipboard.writeText(url);
        void window.showInformationMessage('Copied a Fullbleed playground link.');
      } finally { copying = false; }
    }

    const preview = { doc, panel, latest, matches: value => !closed && result === value };
    const subscriptions = [
      view.onDidReceiveMessage(guard(message => {
        if (closed) return;
        switch (message?.type) {
          case 'ready': return post();
          case 'save': return save(doc, preview);
          case 'stylesheet': return chooseStylesheet();
          case 'unlink':
            if (sheet && !picking) { pairs.delete(doc); sheet = undefined; refresh(); }
            return;
          case 'copy': return copyLink();
          case 'math':
            if (isHtml || typeof message.enabled !== 'boolean' || message.enabled === options.math) return;
            options = { ...options, math: message.enabled };
            return refresh();
          case 'layout':
            if (isHtml) return;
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
        if ((event.document === doc || event.document === sheet) && event.contentChanges.length) refresh(true);
      }),
      workspace.onDidChangeConfiguration(guard(event => {
        if (isHtml || !event.affectsConfiguration('fullbleed', doc.uri)) return;
        const config = defaults(doc);
        for (const key of ['theme', 'paper', 'math']) {
          if (event.affectsConfiguration('fullbleed.' + key, doc.uri)) options[key] = config[key];
        }
        options.css = config.css;
        refresh();
      })),
      workspace.onDidCloseTextDocument(closing => {
        if (closing === doc) panel.dispose();
        else if (closing === sheet) { pairs.delete(doc); sheet = undefined; refresh(); }
      }),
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

  async function openPair(source) {
    const css = await workspace.openTextDocument({ language: 'css', content: source.css });
    await window.showTextDocument(css, { preview: false });
    const doc = await workspace.openTextDocument({ language: 'html', content: source.html });
    pairs.set(doc, css);
    await window.showTextDocument(doc, { preview: false });
    return doc;
  }

  async function show(language, sampleMath = false) {
    const doc = active(language);
    if (current?.doc === doc) current.panel.reveal(undefined, true);
    else {
      current?.panel.dispose();
      current = create(doc, sampleMath);
    }
    const result = await current.latest();
    if (result) return { pages: result.pages, skippedImages: result.skippedImages };
  }

  function exportPdf(language) {
    const doc = active(language);
    return save(doc, current?.doc === doc ? current : undefined);
  }

  context.subscriptions.push(
    commands.registerCommand('fullbleed.previewMarkdown', guard(() => show('markdown'))),
    commands.registerCommand('fullbleed.exportMarkdown', guard(() => exportPdf('markdown'))),
    commands.registerCommand('fullbleed.previewHtml', guard(() => show('html'))),
    commands.registerCommand('fullbleed.exportHtml', guard(() => exportPdf('html'))),
    commands.registerCommand('fullbleed.sampleHtml', guard(async () => {
      const doc = await openPair(ticket);
      if (window.activeTextEditor?.document === doc) return show('html');
    })),
    commands.registerCommand('fullbleed.openPlayground', guard(async () => {
      const link = await window.showInputBox({
        title: 'Open Fullbleed playground link',
        prompt: 'Open HTML and CSS as unsaved editors for review. This does not fetch or render the link.',
        placeHolder: 'https://docs.fullbleed.dev/playground/#code-v1-…',
      });
      if (!link) return;
      await openPair(readPlaygroundLink(link.trim()));
      void window.showInformationMessage('Review both editors, then run Fullbleed: Preview HTML as PDF from the HTML editor.');
    })),
    commands.registerCommand('fullbleed.sampleMath', guard(async () => {
      const content = await readFile(join(__dirname, 'physics.md'), 'utf8');
      const doc = await workspace.openTextDocument({ language: 'markdown', content });
      await window.showTextDocument(doc, { preview: false });
      if (window.activeTextEditor?.document === doc) return show('markdown', true);
    })),
    commands.registerCommand('fullbleed.sampleMarkdown', guard(async () => {
      const doc = await workspace.openTextDocument({ language: 'markdown', content: sample });
      await window.showTextDocument(doc);
      return show('markdown');
    })),
    { dispose() { current?.panel.dispose(); return engine.dispose(); } },
  );
}

function activate(context) {
  start(require('vscode'), context, printer());
}

module.exports = { activate, start };

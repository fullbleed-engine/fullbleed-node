// SPDX-License-Identifier: MIT
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { posix } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { start } = require('../src/extension.cjs');

function uri(path) { return { path, scheme: 'file', toString: () => path }; }

function setup(t, render) {
  const events = new Map();
  const on = name => handle => {
    events.set(name, handle);
    return { dispose: () => events.delete(name) };
  };
  const emit = (name, data) => events.get(name)?.(data);
  const copied = [];
  const commits = [], renders = [], errors = [], messages = [], reads = [];
  const doc = { version: 1, languageId: 'markdown', uri: uri('/desk/note.md'), getText: () => '# Unsaved' };
  const view = {
    cspSource: 'https://test.example', asWebviewUri: file => file.path,
    onDidReceiveMessage: on('message'), postMessage: message => messages.push(message),
  };
  const panel = { webview: view, onDidDispose: on('dispose'), dispose: () => emit('dispose'), reveal() {} };
  const window = {
    activeTextEditor: { document: doc }, createWebviewPanel: () => panel,
    showErrorMessage: error => errors.push(error), showInformationMessage: async () => undefined,
    showSaveDialog: ({ defaultUri }) => defaultUri,
    showWarningMessage: async () => undefined, showOpenDialog: async () => [uri('/desk/photo.jpg')],
  };
  const config = { printCss: 'h1 {color: navy}' };
  const workspace = {
    fs: {
      stat: () => ({ size: 2 }), readFile: file => { reads.push(file.path); return Buffer.from('ab'); },
      writeFile: (file, bytes) => commits.push([file.path, bytes.toString()]),
    },
    isTrusted: true,
    getConfiguration: () => ({ get: (key, fallback) => config[key] ?? fallback }),
    onDidChangeTextDocument: on('text'), onDidChangeConfiguration: on('config'),
    onDidCloseTextDocument: on('close'),
  };
  const context = { extensionUri: uri('/extension'), subscriptions: [] };
  const result = label => ({
    pages: 2, previews: [Buffer.from(label), Buffer.from('next')], pdf: Buffer.from(label), skippedImages: 0,
  });
  start({
    env: { clipboard: { writeText: url => copied.push(url) } },
    commands: { registerCommand: (name, handler) => on(name)(handler) },
    window, workspace, ViewColumn: { Beside: 2 },
    Uri: { joinPath: (base, ...parts) => uri(posix.join(base.path, ...parts)) },
  }, context, {
    render(text, options, signal, preview) {
      renders.push({ text, options, signal, preview });
      return render ? render(renders.length, result) : result(text + options.theme);
    },
    dispose() {},
  });
  t.after(() => { for (const subscription of context.subscriptions) subscription.dispose(); });
  return {
    commits, renders, copied, errors, messages, reads, window, workspace, config, doc, view, emit,
    latest: () => messages.at(-1),
    show: () => emit('fullbleed.previewMarkdown'), save: () => emit('fullbleed.exportMarkdown'),
    message: (type, data) => emit('message', { type, ...data }),
    edit(text) {
      doc.version++;
      doc.getText = () => text;
      emit('text', { document: doc, contentChanges: [{}] });
    },
  };
}

test('editor, page controls, selected layout and cached PDF use the same version', async t => {
  const app = setup(t);
  await app.show();
  assert.match(app.view.html, /default-src 'none'/);
  assert.doesNotMatch(app.view.html, /Unsaved/);
  assert.equal(app.latest().pages, 2);
  assert.equal(app.renders[0].options.css, app.config.printCss);
  await app.message('page', { index: 1 });
  assert.equal(app.latest().index, 1);
  await app.message('page', { index: 10 });
  assert.equal(app.latest().index, 1);
  await app.message('layout', { theme: 'ink', paper: 'Letter' });
  await app.save();
  assert.equal(app.renders.length, 2);
  assert.equal(app.renders[1].options.paper, 'Letter');
  assert.deepEqual(app.commits, [['/desk/note.pdf', '# Unsavedink']]);
  await app.message('images', { path: '/not/from/picker.jpg' });
  assert.deepEqual(app.reads, ['/desk/photo.jpg']);
  assert.equal(app.latest().images, 1);
  await app.message('clear');
  assert.equal(app.latest().images, 0);
  app.emit('close', app.doc);
  const total = app.messages.length;
  app.edit('New');
  assert.equal(app.messages.length, total);
});

test('a stale render cannot win, even if cancellation races completion', async t => {
  let finish;
  const app = setup(t, (n, result) => n === 1 ?
    new Promise(resolve => { finish = () => resolve(result('obsolete')); }) : result('latest'));
  const first = app.show();
  app.edit('# Second');
  app.edit('# Third');
  assert.ok(app.renders[0].signal.aborted);
  assert.equal(app.latest().busy, true);
  await delay(460);
  finish();
  await first;
  assert.equal(app.renders.length, 2);
  assert.equal(app.renders[1].text, '# Third');
  assert.ok(app.latest().src.endsWith(Buffer.from('latest').toString('base64')));
  await app.message('save');
  assert.deepEqual(app.commits, [['/desk/note.pdf', 'latest']]);
});

test('cancel, wrong extension, source edit and layout change during save all suppress writes', async t => {
  const app = setup(t);
  await app.show();
  app.window.showSaveDialog = () => undefined;
  await app.save();
  assert.equal(app.errors.length, 0);
  app.window.showSaveDialog = () => app.doc.uri;
  await app.save();
  app.window.showSaveDialog = () => { app.edit('edited'); return uri('/x.pdf'); };
  await app.save();
  app.window.showSaveDialog = async () => {
    await app.message('layout', { theme: 'studio', paper: 'A4' });
    return uri('/x.pdf');
  };
  await app.save();
  assert.equal(app.errors.length, 3);
  assert.deepEqual(app.commits, []);
});

test('direct export respects Restricted Mode, warns about omissions and asks where to write', async t => {
  const app = setup(t, (_, result) => ({ ...result('direct'), skippedImages: 2 }));
  app.workspace.isTrusted = false;
  app.doc.isUntitled = true;
  await app.save();
  assert.equal(app.renders[0].preview, false);
  assert.equal(app.renders[0].options.css, '');
  assert.deepEqual(app.commits, []);
  app.window.showWarningMessage = (_, __, confirm) => confirm;
  app.window.showSaveDialog = ({ defaultUri }) => { assert.equal(defaultUri, undefined); return uri('/a.pdf'); };
  await app.save();
  assert.deepEqual(app.commits, [['/a.pdf', 'direct']]);
});

test('bad input drops cached bytes and a fresh layout can recover', async t => {
  const app = setup(t, (n, result) => {
    if (n === 2) throw new Error('too large');
    return result('valid');
  });
  await app.show();
  app.edit('bad');
  await app.save();
  assert.equal(app.latest().status, 'too large');
  assert.equal(app.latest().src, '');
  assert.deepEqual(app.commits, []);
  app.edit('valid');
  await app.save();
  assert.deepEqual(app.commits, [['/desk/note.pdf', 'valid']]);
});

function htmlEditor(t) {
  const app = setup(t);
  app.doc.languageId = 'html';
  app.doc.uri = uri('/desk/ticket.html');
  app.doc.getText = () => '<h1>Untitled ticket</h1>';
  const css = {
    uri: uri('/desk/ticket.css'), version: 1, languageId: 'css',
    getText: () => 'h1 { color: blue }',
  };
  app.workspace.textDocuments = [app.doc, css];
  app.workspace.asRelativePath = target => target.path;
  app.window.showQuickPick = async items => items[0];
  return { ...app, css, html: () => app.emit('fullbleed.previewHtml'),
    exportHtml: () => app.emit('fullbleed.exportHtml'),
    restyle(text) {
      css.getText = () => text;
      css.version++;
      app.emit('text', { document: css, contentChanges: [{}] });
    } };
}

test('explicit CSS follows dirty text, invalidates saved results and detaches on close', async t => {
  const app = htmlEditor(t);
  await app.html();
  assert.equal(app.latest().isHtml, true);
  assert.equal(app.renders[0].options.css, '');
  assert.doesNotMatch(app.view.html, /Untitled ticket/);
  await app.message('stylesheet', { path: '/not/the/editor.css' });
  assert.equal(app.latest().stylesheet, 'ticket.css');
  assert.deepEqual(app.reads, []);
  assert.equal(app.renders.at(-1).options.css, app.css.getText());
  await app.message('layout', { theme: 'ink', paper: 'Letter' });
  assert.equal(app.renders.length, 2);
  app.restyle('h1 { color: green }');
  assert.equal(app.latest().busy, true);
  await app.exportHtml();
  assert.equal(app.renders.at(-1).options.css, 'h1 { color: green }');
  assert.equal(app.commits[0][0], '/desk/ticket.pdf');
  app.window.showSaveDialog = ({ defaultUri }) => {
    app.restyle('h1 { color: red }');
    return defaultUri;
  };
  await app.exportHtml();
  assert.equal(app.commits.length, 1);
  assert.match(app.errors.at(-1), /changed/);
  await app.message('unlink');
  assert.equal(app.latest().stylesheet, '');
  await app.message('stylesheet');
  app.emit('close', app.css);
  assert.equal(app.latest().stylesheet, '');
  assert.equal(app.renders.at(-1).options.css, '');
});

test('copying source requires consent and a consistent HTML and CSS snapshot', async t => {
  const app = htmlEditor(t);
  await app.html();
  await app.message('stylesheet');
  await app.message('copy');
  assert.deepEqual(app.copied, []);
  const approval = (message, opts, answer) => {
    assert.match(message, /comments/);
    assert.ok(opts.modal);
    return answer;
  };
  app.window.showWarningMessage = (...args) => {
    app.restyle('p {}');
    return approval(...args);
  };
  await app.message('copy');
  assert.deepEqual(app.copied, []);
  assert.match(app.errors.at(-1), /source changed/);
  app.window.showWarningMessage = approval;
  await app.message('copy');
  const { playgroundLink } = require('../src/html.cjs');
  assert.deepEqual(app.copied, [playgroundLink(app.doc.getText(), { css: 'p {}' })]);
  await app.message('images');
  await app.message('copy');
  assert.equal(app.copied.length, 1);
  assert.match(app.errors.at(-1), /local files/);
});

test('opening a link is review-only and direct export tracks the paired CSS', async t => {
  const { playgroundLink } = require('../src/html.cjs');
  const app = htmlEditor(t);
  const opened = [];
  app.workspace.openTextDocument = async ({ language, content }) => {
    const doc = language === 'css' ? app.css : app.doc;
    doc.getText = () => content;
    doc.isUntitled = true;
    return doc;
  };
  app.window.showTextDocument = async (document, options) => {
    assert.equal(options.preview, false);
    opened.push(document);
    app.window.activeTextEditor = { document };
  };
  const paste = async value => {
    app.window.showInputBox = async () => value;
    await app.emit('fullbleed.openPlayground');
  };
  await paste(undefined);
  await paste('https://example.com/');
  assert.equal(app.errors.length, 1);
  assert.deepEqual(opened, []);
  await paste(playgroundLink('<p>Private</p>', { css: 'p { color: red }' }));
  assert.deepEqual(opened, [app.css, app.doc]);
  assert.deepEqual(app.renders, []);
  assert.deepEqual(app.reads, []);
  app.window.showSaveDialog = () => { app.restyle('p { color: grey }'); return uri('/x.pdf'); };
  await app.exportHtml();
  assert.deepEqual(app.commits, []);
  assert.match(app.errors.at(-1), /changed/);
  assert.equal(app.renders[0].options.css, 'p { color: red }');
  app.window.showSaveDialog = () => uri('/x.pdf');
  await app.exportHtml();
  assert.equal(app.commits.length, 1);
  assert.equal(app.renders.at(-1).options.css, 'p { color: grey }');
  await app.html();
  assert.equal(app.latest().stylesheet, 'ticket.css');
  await app.message('unlink');
  assert.equal(app.renders.at(-1).options.css, '');
  app.emit('dispose');
  await app.exportHtml();
  assert.equal(app.renders.at(-1).options.css, '');
});

test('TeX can be toggled independently of paper, theme, settings and images', async t => {
  const app = setup(t);
  app.config.math = true;
  await app.save();
  assert.equal(app.renders[0].options.math, true);
  await app.show();
  assert.equal(app.latest().math, true);
  await app.message('math', { enabled: 'false' });
  await app.message('math', { enabled: true });
  assert.equal(app.renders.length, 2);
  await app.message('math', { enabled: false });
  await app.message('layout', { theme: 'studio', paper: 'Letter' });
  await app.message('images');
  app.emit('config', { affectsConfiguration: key => ['fullbleed', 'fullbleed.printCss'].includes(key) });
  await app.show();
  assert.equal(app.latest().math, false);
  app.emit('config', { affectsConfiguration: key => ['fullbleed', 'fullbleed.math'].includes(key) });
  await app.show();
  assert.equal(app.latest().math, true);
  assert.equal(app.latest().theme, 'studio');
  assert.equal(app.latest().paper, 'Letter');
  assert.equal(app.latest().images, 1);
  assert.deepEqual(app.errors, []);
});

test('a failed TeX preview blocks saving the last good PDF until correction', async t => {
  const app = setup(t, (number, result) => {
    if (number === 2) throw new Error('Equation 2. Check the TeX syntax or simplify the expression.');
    return result(number === 1 ? 'plain' : 'fixed');
  });
  await app.show();
  await app.message('math', { enabled: true });
  assert.match(app.latest().status, /Equation 2/);
  assert.equal(app.latest().src, '');
  assert.equal(app.latest().pages, 0);
  assert.equal(app.latest().math, true);
  await app.save();
  assert.match(app.errors[0], /successful preview/);
  assert.equal(app.commits.length, 0);
  app.edit('# Energy\n\n$E=mc^2$');
  await app.save();
  assert.equal(app.renders.at(-1).options.math, true);
  assert.deepEqual(app.commits, [['/desk/note.pdf', 'fixed']]);
});

test('switching TeX while choosing a destination never saves an obsolete preview', async t => {
  const app = setup(t);
  await app.show();
  app.window.showSaveDialog = async ({ defaultUri }) => {
    await app.message('math', { enabled: true });
    return defaultUri;
  };
  await app.save();
  assert.match(app.errors[0], /layout changed/);
  assert.equal(app.commits.length, 0);
  app.doc.languageId = 'html';
  app.emit('dispose');
  await app.emit('fullbleed.previewHtml');
  const count = app.renders.length;
  await app.message('math', { enabled: true });
  assert.equal(app.renders.length, count);
  assert.equal(app.latest().math, false);
});

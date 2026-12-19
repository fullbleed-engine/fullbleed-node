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
    commits, renders, errors, messages, reads, window, workspace, config, doc, view, emit,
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

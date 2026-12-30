// SPDX-License-Identifier: MIT
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

exports.run = async () => {
  const extension = vscode.extensions.getExtension('fullbleed-engine.fullbleed-markdown-pdf');
  assert.ok(extension, 'VSIX was not installed');
  const directory = process.env.FULLBLEED_INSTALL;
  assert.equal(fs.realpathSync(path.dirname(extension.extensionPath)), fs.realpathSync(directory));
  const run = name => vscode.commands.executeCommand('fullbleed.' + name);
  const sample = await run('sampleMarkdown');
  assert.equal(extension.isActive, true);
  assert.deepEqual(sample, { pages: 1, skippedImages: 0 });
  const editor = vscode.window.activeTextEditor;
  assert.equal(editor.document.languageId, 'markdown');
  assert.ok(editor.document.isUntitled);
  assert.match(editor.document.getText(), /The hour after sunset/);
  const position = editor.document.positionAt(editor.document.getText().length);
  await editor.edit(edit => edit.insert(position, '\n\n![Omitted](missing.jpg)\n\n' +
    'More notes from the trail.\n\n'.repeat(60)));
  const edited = await run('previewMarkdown');
  assert.ok(edited.pages > 1);
  assert.equal(edited.skippedImages, 1);
  const panels = vscode.window.tabGroups.all.flatMap(group => group.tabs)
    .filter(tab => tab.input instanceof vscode.TabInputWebview && tab.label.startsWith('PDF'));
  assert.equal(panels.length, 1);
  await vscode.window.tabGroups.close(panels);
  // Exercise a real workspace write without any native dialog or OS input.
  // Use the installed code and VS Code services, substituting only the
  // command registry and dialog responses for this second, direct export.
  const { start } = require(path.join(extension.extensionPath, 'src/extension.cjs'));
  const { printer } = require(path.join(extension.extensionPath, 'src/print.cjs'));
  const destination = vscode.Uri.file(path.join(path.dirname(directory), 'edited.pdf'));
  const context = { extensionUri: extension.extensionUri, subscriptions: [] };
  const handlers = new Map();
  const dialogs = [];
  start({
    workspace: vscode.workspace, Uri: vscode.Uri,
    window: {
      activeTextEditor: editor,
      showWarningMessage: async (message, options, answer) => { dialogs.push('warning'); return answer; },
      showSaveDialog: async () => { dialogs.push('save'); return destination; },
      showInformationMessage: async () => undefined,
      showErrorMessage: message => assert.fail(message),
    },
    commands: {
      registerCommand(name, handler) {
        handlers.set(name, handler);
        return { dispose() { handlers.delete(name); } };
      },
    },
  }, context, printer());
  try {
    const saved = await handlers.get('fullbleed.exportMarkdown')();
    assert.deepEqual(saved, edited);
    assert.deepEqual(dialogs, ['warning', 'save']);
    const output = fs.readFileSync(destination.fsPath);
    assert.equal(output.toString('ascii', 0, 5), '%PDF-');
    fs.writeFileSync(path.join(path.dirname(process.env.FULLBLEED_RESULT), 'edited.pdf'), output);
  } finally {
    for (const item of context.subscriptions) await item.dispose();
  }
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  const existing = new Set(vscode.workspace.textDocuments);
  const htmlSample = await run('sampleHtml');
  assert.deepEqual(htmlSample, { pages: 1, skippedImages: 0 });
  assert.equal(vscode.window.activeTextEditor.document.languageId, 'html');
  const htmlPreview = await run('previewHtml');
  assert.deepEqual(htmlPreview, htmlSample);
  const tabs = vscode.window.tabGroups.all.flatMap(group => group.tabs)
    .filter(tab => tab.input instanceof vscode.TabInputWebview && tab.label.startsWith('PDF'));
  assert.equal(tabs.length, 1);
  await vscode.window.tabGroups.close(tabs);

  // Follow actual dirty editors in the installed host. Substitute the link
  // prompt and destination dialog, keeping the real preview and save handlers.
  const earlier = new Set(vscode.workspace.textDocuments);
  const ticket = { extensionUri: extension.extensionUri, subscriptions: [] };
  const folder = path.dirname(process.env.FULLBLEED_RESULT);
  let opened = 0;
  let name = 'installed-ticket';
  let mathSample, mathRevision;
  const close = async () => {
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  };
  start({
    workspace: vscode.workspace, Uri: vscode.Uri, ViewColumn: vscode.ViewColumn,
    commands: { registerCommand(id, fn) {
      handlers.set(id, fn);
      return { dispose: () => handlers.delete(id) };
    } },
    window: {
      get activeTextEditor() { return vscode.window.activeTextEditor; },
      createWebviewPanel: (...args) => { opened++; return vscode.window.createWebviewPanel(...args); },
      showInputBox: async () => fs.readFileSync(path.join(folder, 'ticket.url.txt'), 'utf8'),
      showTextDocument: (...args) => vscode.window.showTextDocument(...args),
      showSaveDialog: async () => vscode.Uri.file(path.join(path.dirname(directory), name + '.pdf')),
      showInformationMessage: async () => undefined,
      showErrorMessage: message => assert.fail(message),
    },
  }, ticket, printer());
  try {
    const invoke = action => handlers.get('fullbleed.' + action)();
    await invoke('openPlayground');
    assert.equal(opened, 0);
    const source = vscode.window.activeTextEditor.document;
    const sheet = vscode.workspace.textDocuments.find(d => !earlier.has(d) && d.languageId === 'css');
    assert.ok(source.isUntitled && sheet?.isUntitled);
    async function saveHtml() {
      assert.deepEqual(await invoke('exportHtml'), htmlSample);
      const pdf = fs.readFileSync(path.join(path.dirname(directory), name + '.pdf'));
      fs.writeFileSync(path.join(folder, name + '.pdf'), pdf);
    }
    assert.deepEqual(await invoke('previewHtml'), htmlSample);
    assert.equal(opened, 1);
    await saveHtml();
    const edits = new vscode.WorkspaceEdit();
    for (const [doc, before, after] of [[source, 'After Hours', 'Moonlight'], [sheet, '#ffb38d', '#ffdb75']]) {
      const i = doc.getText().indexOf(before);
      assert.ok(i >= 0);
      edits.replace(doc.uri, new vscode.Range(doc.positionAt(i), doc.positionAt(i + before.length)), after);
    }
    assert.ok(await vscode.workspace.applyEdit(edits));
    assert.ok(source.isDirty && sheet.isDirty);
    name = 'installed-moonlight';
    await saveHtml();

    // The sample must turn on TeX without changing the workspace default.
    mathSample = await invoke('sampleMath');
    assert.deepEqual(mathSample, { pages: 1, skippedImages: 0 });
    const mathEditor = vscode.window.activeTextEditor;
    const doc = mathEditor.document;
    assert.equal(doc.languageId, 'markdown');
    assert.ok(doc.isUntitled);
    assert.equal(doc.getText().replace(/\r\n/g, '\n'), fs.readFileSync(path.join(folder, 'physics.md'), 'utf8'));
    async function exportSheet(prefix) {
      name = 'installed-' + prefix;
      const result = await invoke('exportMarkdown');
      assert.deepEqual(result, mathSample);
      const bytes = fs.readFileSync(path.join(path.dirname(directory), name + '.pdf'));
      assert.deepEqual(bytes, fs.readFileSync(path.join(folder, prefix + '.pdf')));
      fs.writeFileSync(path.join(folder, name + '.pdf'), bytes);
      return result;
    }
    await exportSheet('physics');
    const revision = fs.readFileSync(path.join(folder, 'swing.md'), 'utf8');
    assert.ok(await mathEditor.edit(edit => edit.replace(
      new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), revision)));
    assert.ok(doc.isDirty);
    mathRevision = await exportSheet('swing');
  } finally {
    for (const item of ticket.subscriptions) await item.dispose();
  }
  for (const doc of vscode.workspace.textDocuments.filter(doc => doc.isUntitled && !existing.has(doc))) {
    if (!doc.isClosed) {
      await vscode.window.showTextDocument(doc);
      await close();
    }
  }
  fs.writeFileSync(process.env.FULLBLEED_RESULT, JSON.stringify({
    profile: path.basename(path.dirname(directory)), version: vscode.version,
    node: process.version, platform: process.platform, extension: extension.packageJSON.version,
    sample, edited, dialogs, htmlSample, htmlPreview, mathSample, mathRevision,
  }, null, 2));
};

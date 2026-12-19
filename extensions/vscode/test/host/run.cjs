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
  fs.writeFileSync(process.env.FULLBLEED_RESULT, JSON.stringify({
    profile: path.basename(path.dirname(directory)), version: vscode.version,
    node: process.version, platform: process.platform, extension: extension.packageJSON.version,
    sample, edited, dialogs,
  }, null, 2));
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
};

// SPDX-License-Identifier: MIT
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests } = require('@vscode/test-electron');

async function main() {
  const base = path.resolve(process.env.VSCODE_TEST_TEMP || 'target');
  fs.mkdirSync(base, { recursive: true });
  const root = fs.mkdtempSync(path.join(base, 'profile-'));
  const executable = process.env.VSCODE_EXECUTABLE_PATH ||
    await downloadAndUnzipVSCode({ version: process.env.VSCODE_TEST_VERSION || 'stable', cachePath: base });
  const install = path.join(root, 'extensions');
  const profile = ['--user-data-dir=' + path.join(root, 'user'), '--extensions-dir=' + install];
  const vsix = path.resolve('output/fullbleed-markdown-pdf.vsix');
  const js = process.env.VSCODE_CLI_JS || (process.platform === 'win32' ?
    path.join(path.dirname(executable), 'resources/app/out/cli.js') : undefined);
  const cli = js ? [executable, js] :
    resolveCliArgsFromVSCodeExecutablePath(executable, { reuseMachineInstall: true });
  const env = { ...process.env };
  delete env.VSCODE_IPC_HOOK_CLI;
  delete env.VSCODE_PORTABLE;
  delete env.ELECTRON_RUN_AS_NODE;
  if (js) env.ELECTRON_RUN_AS_NODE = '1';
  const args = [...cli.slice(1), ...profile, '--install-extension', vsix, '--force'];
  execFileSync(cli[0], args, { stdio: 'inherit', env, windowsHide: true, timeout: 120000 });

  // Load a separate test driver. The production extension must be found in
  // the installation directory and cannot resolve imports from our checkout.
  const output = path.resolve('output/installed.json');
  await runTests({
    vscodeExecutablePath: executable,
    extensionDevelopmentPath: path.join(__dirname, 'host'),
    extensionTestsPath: path.join(__dirname, 'host/run.cjs'),
    extensionTestsEnv: { FULLBLEED_INSTALL: install, FULLBLEED_RESULT: output,
      VSCODE_IPC_HOOK_CLI: undefined, VSCODE_PORTABLE: undefined, ELECTRON_RUN_AS_NODE: undefined },
    launchArgs: [...profile, '--disable-telemetry', '--disable-gpu', '--new-window'],
  });
  const report = JSON.parse(fs.readFileSync(output, 'utf8'));
  if (report.profile !== path.basename(root)) throw new Error('Expected a fresh install report.');
  console.log('Installed VSIX verified', report);
}

main().catch(error => { console.error(error); process.exitCode = 1; });

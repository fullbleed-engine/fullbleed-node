// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Compile with the oldest supported Angular line, using its own pinned TypeScript.
// App builds link this partial declaration with their installed Angular version.
export async function buildAngular(root) {
  const cwd = join(root, 'angular');
  const compiler = join(cwd, 'node_modules/@angular/compiler-cli');
  const { bin } = JSON.parse(await readFile(join(compiler, 'package.json'), 'utf8'));
  execFileSync(process.execPath, [join(compiler, bin.ngc), '-p', 'tsconfig.json'], { cwd, stdio: 'inherit' });
  const files = {};
  for (const name of ['dist/angular.js', 'dist/angular.d.ts']) {
    const bytes = await readFile(join(root, name));
    files[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  return files;
}

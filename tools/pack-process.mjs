// SPDX-License-Identifier: MIT
// A spawnSync status of null can mean either a signal or a spawn failure.
// Never infer a signal from a numeric exit code (including 139).
export function checkProcess(step, result, fallback = '') {
  if (result.status === 0 && !result.signal && !result.error) return;
  const details = {
    step, node: process.version, platform: process.platform, arch: process.arch,
    status: result.status ?? null,
    signal: result.signal ?? null,
    error: result.error?.code ?? result.error?.name ?? null,
  };
  const stderr = result.stderr?.toString().trim();
  const message = [JSON.stringify(details), result.error?.message, stderr || fallback]
    .filter(Boolean).join('\n');
  throw new Error(message, { cause: result.error });
}

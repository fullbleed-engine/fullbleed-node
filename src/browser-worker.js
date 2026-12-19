// SPDX-License-Identifier: MIT
import { serve, version } from './browser-runtime.js';

serve(async name => {
  const url = new URL(name, self.location.href);
  url.searchParams.set('v', version);
  const response = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
});

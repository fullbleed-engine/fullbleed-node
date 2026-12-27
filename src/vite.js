// SPDX-License-Identifier: MIT
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readBrowserAssets } from './browser-assets.cjs';

function contentType(name) {
  if (name.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (name.endsWith('.wasm')) return 'application/wasm';
  if (name.endsWith('.ttf')) return 'font/ttf';
  if (name.endsWith('.json')) return 'application/json';
  return 'text/plain; charset=utf-8';
}

/** Serve the installed, verified browser runtime and include it in client builds. */
export function fullbleed(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)
      || Object.keys(options).some(key => key !== 'directory')) {
    throw new TypeError('fullbleed() accepts only a directory option.');
  }
  const { directory = 'fullbleed' } = options;
  if (typeof directory !== 'string' || !directory.split('/').every(part => /^[a-zA-Z0-9_-]+$/.test(part))) {
    throw new TypeError('Choose a relative Fullbleed directory such as "fullbleed" or "assets/pdf".');
  }

  return {
    name: 'fullbleed:browser-assets',
    // Do not copy web assets into server bundles in multi-environment apps.
    applyToEnvironment(environment) {
      return environment.config.consumer === 'client';
    },
    configResolved(config) {
      if (config.publicDir && existsSync(join(config.publicDir, directory))) {
        throw new Error(`Fullbleed: the directory "${directory}" already exists under publicDir. ` +
          'Choose a different directory or keep using the manual asset copy without the plugin.');
      }
    },
    async configureServer(server) {
      // Middleware runs before Vite strips the base and before its SPA fallback.
      const prefix = server.config.base + directory + '/';
      const { files } = await readBrowserAssets();
      const assets = new Map(files.map(({ name, data }) => [prefix + name, data]));
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?', 1)[0];
        if (!path?.startsWith(prefix) || !['GET', 'HEAD'].includes(request.method)) return next();
        // Never resolve a request path on disk. Only manifest entries can be served.
        const data = assets.get(path);
        if (!data) {
          response.statusCode = 404;
          response.end();
          return;
        }
        response.setHeader('Content-Type', contentType(path));
        response.setHeader('Content-Length', data.length);
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Cache-Control', 'no-store');
        response.end(request.method === 'HEAD' ? undefined : data);
      });
    },
    async generateBundle(_options, bundle) {
      const { files } = await readBrowserAssets();
      for (const { name, data } of files) {
        const fileName = `${directory}/${name}`;
        if (Object.hasOwn(bundle, fileName)) {
          this.error(`Fullbleed: another build output already uses ${fileName}.`);
        }
        this.emitFile({ type: 'asset', fileName, source: data });
      }
    },
  };
}

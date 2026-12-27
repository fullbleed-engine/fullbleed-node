// SPDX-License-Identifier: MIT
import { defineConfig } from 'vite';
import { fullbleed, type FullbleedViteOptions } from 'fullbleed/vite';

const options: FullbleedViteOptions = { directory: 'assets/pdf' };
defineConfig({ plugins: [fullbleed(options)] });
defineConfig({ plugins: [fullbleed()] });
// @ts-expect-error A directory is a relative path.
fullbleed({ directory: true });
// @ts-expect-error Renderer options don't configure the build.
fullbleed({ assetBaseUrl: '/example/' });

import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [sveltekit({
    adapter: adapter({ out: mode === 'pages' ? 'build-pages' : 'build', precompress: false }),
    paths: {
      base: mode === 'pages' ? '/fullbleed-node/svelte' : '',
      relative: false
    }
  })],
  // Leave the Node worker beside its package at runtime.
  ssr: { external: ['fullbleed'] }
}));

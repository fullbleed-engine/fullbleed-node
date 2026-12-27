import { fullbleed } from 'fullbleed/vite';
import { defineConfig } from 'vite';

export default defineConfig({ base: './', plugins: [fullbleed()], build: { assetsInlineLimit: 0 } });

import { fullbleed } from 'fullbleed/vite';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  base: './',
  plugins: [fullbleed(), vue()],
  build: { assetsInlineLimit: 0 },
});

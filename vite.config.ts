import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import postcss from './postcss.config.mts';
const projectRoot = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  plugins: [vue()],
  css: { postcss },
  root: 'src/renderer',
  base: './',
  cacheDir: '.cache/vite',
  resolve: { alias: { '@': projectRoot + 'src/' } },
  build: {
    outDir: '../../build/renderer',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('vue') || id.includes('pinia')) return 'vendor-vue';
          return undefined;
        },
      },
    },
  },
});

import { resolve } from 'path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// The Vue port of the beam demo. The library is aliased to SOURCE, as the
// React site does, so editing the library hot-reloads this page.
export default defineConfig({
  plugins: [vue()],
  base: '/',
  server: { port: 5179 },
  resolve: {
    alias: {
      'border-beam/vue': resolve(__dirname, '../../packages/border-beam/src/vue/index.ts'),
      'border-beam': resolve(__dirname, '../../packages/border-beam/src/index.ts'),
    },
  },
});

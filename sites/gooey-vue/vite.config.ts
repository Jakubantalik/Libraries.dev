import { resolve } from 'path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// The Vue port of the gooey demo. The library is aliased to SOURCE, as the
// React playground does.
export default defineConfig({
  plugins: [vue()],
  base: '/',
  server: { port: 5180 },
  resolve: {
    alias: {
      'liquid-gooey/vue': resolve(__dirname, '../../packages/liquid-gooey/src/vue/index.ts'),
      'liquid-gooey': resolve(__dirname, '../../packages/liquid-gooey/src/index.ts'),
    },
  },
});

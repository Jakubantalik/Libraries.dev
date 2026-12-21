import { resolve } from 'path';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// The Vue port of the orbs site. Same shape as sites/orbs/vite.config.ts:
// the library is aliased to SOURCE so editing the engine hot-reloads this page
// with no rebuild in between.
//
// Engine first: a bare 'thinking-orbs' alias would also swallow
// 'thinking-orbs/engine' and 'thinking-orbs/vue' and resolve them to the React
// component entry.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  base: '/',
  server: { port: 5178 },
  resolve: {
    alias: {
      'thinking-orbs/engine': resolve(__dirname, '../../packages/thinking-orbs/src/engine/index.ts'),
      'thinking-orbs/vue': resolve(__dirname, '../../packages/thinking-orbs/src/vue/index.ts'),
      'thinking-orbs': resolve(__dirname, '../../packages/thinking-orbs/src/index.ts'),
    },
  },
});

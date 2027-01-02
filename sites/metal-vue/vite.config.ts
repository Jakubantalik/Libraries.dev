import { resolve } from 'path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// The Vue port of the metal demo. The library is aliased to SOURCE, as the
// other Vue ports do, so editing the library hot-reloads this page.
export default defineConfig({
  plugins: [vue()],
  base: '/',
  server: { port: 5181 },
  resolve: {
    alias: {
      'metal-fx/vue': resolve(__dirname, '../../packages/metal-fx/src/vue/index.ts'),
      'metal-fx': resolve(__dirname, '../../packages/metal-fx/src/index.ts'),
    },
  },
});

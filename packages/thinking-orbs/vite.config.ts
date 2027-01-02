import { resolve } from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default defineConfig({
  plugins: [
    react(),
    dts({
      include: ['src'],
      // The Vue entry is source-only for now — it is not in the published
      // export map, so emitting declarations for it would only ship a
      // `dist/vue/index.d.ts` pointing at an SFC with no declaration.
      exclude: ['src/vue'],
      // two entry points now, so types are emitted per-file rather than
      // rolled into one index.d.ts
      rollupTypes: false
    })
  ],
  build: {
    // Left readable: the Studio agent shows a mode's frame function to the
    // model via Function.prototype.toString, and consumers minify anyway.
    minify: false,
    lib: {
      // `engine` is the React-free geometry surface the native ports consume.
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        engine: resolve(__dirname, 'src/engine/index.ts')
      },
      name: 'ThinkingOrbs',
      // The package is type:module, so the CJS bundle needs a real `.cjs`
      // extension — a `.js` file would be parsed as ESM and its
      // `exports.*` assignments would silently produce an empty require().
      fileName: (format, entryName) => (format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`),
      formats: ['es', 'cjs']
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: {
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          'react/jsx-runtime': 'jsxRuntime'
        }
      }
    }
  }
});

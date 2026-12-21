// Lets a plain `tsc` resolve the SFC imports in `./index.ts`. The package's own
// `typecheck` script runs plain tsc; `vue-tsc` resolves `.vue` itself and
// ignores this shim.

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

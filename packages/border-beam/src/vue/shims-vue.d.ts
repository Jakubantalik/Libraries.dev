// Lets a plain `tsc` resolve the SFC import in `./index.ts`. The package's own
// `typecheck` script and any project that includes `src` run plain tsc.
//
// `vue-tsc` resolves `.vue` files itself and ignores this shim.

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

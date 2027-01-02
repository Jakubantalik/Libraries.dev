// Lets a plain `tsc` (as opposed to `vue-tsc`) resolve the SFC import in
// `./index.ts`. The React site typechecks `packages/thinking-orbs/src` as part
// of its own project, so without this declaration the Vue entry fails there —
// even though that project never imports it.
//
// `vue-tsc` resolves `.vue` files itself and ignores this shim.

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}

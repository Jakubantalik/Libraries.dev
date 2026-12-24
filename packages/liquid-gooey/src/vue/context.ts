import { inject, provide, type InjectionKey, type Ref } from 'vue';
import type { ObserveEngine } from '../observer';

/** What a `Liquid.Item` needs from its group. Same shape as the React context,
 *  with the two portal targets as refs: the Vue port injects them instead of
 *  passing them down. */
export interface GooeyContextValue {
  portal: Ref<SVGGElement | null>;
  /** The group's liquid fill — default colour of the intruding mix liquid. */
  fill: string;
  getGroup: () => HTMLDivElement | null;
  engine: ObserveEngine;
}

const GOOEY_KEY: InjectionKey<GooeyContextValue> = Symbol('liquid-gooey');

export function provideGooey(value: GooeyContextValue) {
  provide(GOOEY_KEY, value);
}

export function useGooeyContext(): GooeyContextValue {
  const ctx = inject(GOOEY_KEY, null);
  if (!ctx) throw new Error('<Liquid.Item> must be rendered inside a <Liquid> group.');
  return ctx;
}

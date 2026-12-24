// The Vue entry for liquid-gooey.
//
//   <Liquid fill="#0ea5e9" shadow="0 12px 32px rgba(0,0,0,.35)">
//     <Liquid.Item effect="morph" :x="x" :y="y">…</Liquid.Item>
//   </Liquid>
//
// Same silhouette engine, same measurement loop, same geometry helpers as the
// React build; this entry is only the Vue binding.

export { default as Liquid } from './Gooey.vue';
export { default as LiquidItem } from './LiquidItem.vue';
export { default as GooeyItem } from './GooeyItem.vue';

export type { GooeyEffect, LiquidEffect, BendTuning, MorphTuning, MoveTuning } from './types';

export type { EvolveOptions, MoveOptions } from '../observer';
export { EVOLVE_DEFAULTS, MOVE_DEFAULTS } from '../observer';
export { easingFunction, presets } from '../spring';
export type { SpringConfig, Transition, TransitionPreset } from '../spring';
export type { CornerRadii } from '../geometry';

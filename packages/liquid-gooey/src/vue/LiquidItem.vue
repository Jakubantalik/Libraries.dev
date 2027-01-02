<!--
  The public item, Vue edition: two effects, simple normalized knobs, `advanced`
  escape hatches into the raw engine options.

  `<Liquid.Item effect="move" :move="{ springiness: .7 }">` — same names and
  same mapping math as the React `LiquidItem`.
-->
<template>
  <GooeyItem v-bind="gooeyProps">
    <slot />
  </GooeyItem>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import GooeyItem from './GooeyItem.vue';
import { EVOLVE_DEFAULTS, MOVE_DEFAULTS, type EvolveOptions, type MoveOptions } from '../observer';
import type { Transition } from '../spring';
import type { BendTuning, GooeyEffect, LiquidEffect, MorphTuning, MoveTuning } from './types';

const props = withDefaults(
  defineProps<{
    effect?: LiquidEffect;
    morph?: MorphTuning;
    move?: MoveTuning;
    bend?: BendTuning;
    /** Component-driven position: the library animates both the element and
     *  its liquid in perfect sync. */
    x?: number;
    y?: number;
    scale?: number;
    transition?: Transition;
    delay?: number;
    /** Plain-merge items animated by YOUR code: makes the liquid follow the
     *  child's rendered rect. */
    observe?: boolean;
    /** Override the measured border-radius for the liquid (px). */
    radius?: number | [number, number, number, number];
  }>(),
  {
    effect: 'morph',
    morph: undefined,
    move: undefined,
    bend: undefined,
    x: undefined,
    y: undefined,
    scale: undefined,
    transition: undefined,
    delay: undefined,
    observe: undefined,
    radius: undefined,
  }
);

/** Damping ratio from a 0..1 bounciness knob. 0.5 lands exactly on the tuned
 *  defaults' ratio (≈0.45). */
function zeta(bounce: number): number {
  return Math.max(0.12, 1 - 1.1 * Math.min(1, Math.max(0, bounce)));
}

function mapMorphSprings(t: MorphTuning | undefined): EvolveOptions {
  const s = Math.max(0.25, t?.speed ?? 1);
  const k = zeta(t?.bounce ?? 0.5) / zeta(0.5);
  return {
    massStiffness: EVOLVE_DEFAULTS.massStiffness * s * s,
    massDamping: EVOLVE_DEFAULTS.massDamping * s * k,
    sizeStiffness: EVOLVE_DEFAULTS.sizeStiffness * s * s,
    sizeDamping: EVOLVE_DEFAULTS.sizeDamping * s * k,
    // The radius spring stays critically damped at every bounce setting.
    radiusStiffness: EVOLVE_DEFAULTS.radiusStiffness * s * s,
    radiusDamping: EVOLVE_DEFAULTS.radiusDamping * s,
    cornerDuration: EVOLVE_DEFAULTS.cornerDuration / s,
    contentBlur: t?.contentBlur ?? EVOLVE_DEFAULTS.contentBlur,
  };
}

function mapMove(t: MoveTuning | undefined): MoveOptions {
  const p = Math.min(1, Math.max(0, t?.springiness ?? 0.5));
  const stiffness = MOVE_DEFAULTS.stiffness * Math.pow(10, p - 0.5);
  const damping =
    MOVE_DEFAULTS.damping *
    Math.sqrt(stiffness / MOVE_DEFAULTS.stiffness) *
    (zeta(t?.wobble ?? 0.5) / zeta(0.5));
  return {
    stiffness,
    damping,
    stretch: 0.5 * Math.min(1, Math.max(0, t?.stretch ?? 0.36)),
    tail: 0.8 * Math.min(1, Math.max(0, t?.trail ?? 0.575)),
    ...t?.advanced,
  };
}

function mapBend(t: BendTuning | undefined): MoveOptions {
  return {
    ...mapMove({ springiness: 1, stretch: 0, trail: 0 }),
    bend: Math.min(1, Math.max(0, t?.vertical ?? 0.6)),
    bendX: Math.min(1, Math.max(0, t?.horizontal ?? 0.35)),
    ...t?.advanced,
  };
}

const gooeyProps = computed(() => {
  if (props.effect === 'melt') {
    if (import.meta.env.DEV) {
      console.warn(
        '[liquid-gooey/vue] effect="melt" is not ported yet — falling back to "morph".'
      );
    }
    return { effect: 'morph' as GooeyEffect };
  }

  if (props.effect === 'bend') {
    return {
      effect: 'move' as GooeyEffect,
      observe: true,
      move: mapBend(props.bend),
      x: props.x,
      y: props.y,
      scale: props.scale,
      transition: props.transition,
      delay: props.delay,
      radius: props.radius,
    };
  }

  if (props.effect === 'move') {
    return {
      effect: 'move' as GooeyEffect,
      observe: true,
      move: mapMove(props.move),
      radius: props.radius,
    };
  }

  const adv = props.morph?.advanced;
  const shape = !!props.morph?.shape;
  return {
    effect: (shape ? 'evolve' : undefined) as GooeyEffect | undefined,
    observe: props.observe || shape || undefined,
    evolve: shape ? { ...mapMorphSprings(props.morph), ...adv?.evolve } : undefined,
    blobInset: adv?.blobInset,
    bridgeGrow: adv?.bridgeGrow,
    radius: props.radius,
  };
});
</script>

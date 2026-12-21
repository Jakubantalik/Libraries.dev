<!--
  "New" badge, applied verbatim from the design.

  Layers bottom→top:
    1. white fill
    2. metal texture (the live shader, via a full-pill mask so it covers the fill)
    3. gradient white wash, top→bottom
    3b. clean white core under the label — the metal creeps in at the rim only
    4. text
    5. inset white rims

  The gradient and the inset shadows have to sit above the metal canvas (z 0)
  and below the text — on the root they'd be painted under the opaque metal and
  vanish. Both live on one overlay inside the content layer, nested under a
  plain wrapper because MetalFx normalises the *direct* child's background and
  box-shadow.
-->
<template>
  <MetalFx
    preset="chromatic"
    :theme="theme"
    :strength="strength * metalOpacity"
    :shader-scale="shaderScale"
    :mask="mask"
    glow-mode="ring"
    :reflection-targets="reflectionTargets"
    :border-radius="RADIUS * scale"
    :style="{ background: '#ffffff', borderRadius: `${RADIUS * scale}px` }"
  >
    <div :style="boxStyle">
      <!-- layer 3b — clean white core under the label (rim-only metal) -->
      <div aria-hidden="true" :style="coreStyle" />
      <!-- layers 3 + 5 — white gradient and inset rims, over the metal -->
      <div aria-hidden="true" :style="washStyle" />
      <span :style="textStyle" :aria-label="children">{{ children }}</span>
    </div>
  </MetalFx>
</template>

<script setup lang="ts">
import { computed, type CSSProperties } from 'vue';
import MetalFx from './MetalFx.vue';
import type { MetalFxReflectionTarget, MetalFxTheme } from './types';
import type { MaskFn } from '../engine/renderer/core';
import { METAL_BADGE_DEFAULTS, type MetalBadgeCore } from './defaults';

const RADIUS = 55.556;
const W = 45;
const H = 25;
const TEXT_W = 26.667;
const PAD_X = (W - TEXT_W) / 2;

const LAYER: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };

/** `glow` scales the two soft inner glows; the hairline rims stay as designed. */
const shadowFor = (k: number, glow: number) =>
  `inset 0px 0px ${8.333 * k}px 0px rgba(255,255,255,${glow}), ` +
  `inset 0px 0px ${8.333 * k}px 0px rgba(255,255,255,${glow}), ` +
  `inset 0px 0px 0px ${0.833 * k}px rgba(255,255,255,0.5), ` +
  `inset 0px ${0.833 * k}px 0px 0px rgba(255,255,255,0.78)`;

const props = withDefaults(
  defineProps<{
    children?: string;
    strength?: number;
    theme?: MetalFxTheme;
    /** Size multiplier on the design metrics (45×25, 12.222px). */
    scale?: number;
    reflectionTargets?: ReadonlyArray<MetalFxReflectionTarget>;
    /** How much metal shows over the white fill (0..1), multiplied with `strength`. */
    metalOpacity?: number;
    shaderScale?: number;
    core?: MetalBadgeCore;
    /** Top→bottom white wash strength (0..1). */
    gradient?: number;
    /** Inner white glow strength (0..1). */
    glow?: number;
    textColor?: string;
  }>(),
  {
    children: 'New',
    strength: 1,
    theme: undefined,
    scale: 1,
    reflectionTargets: undefined,
    metalOpacity: METAL_BADGE_DEFAULTS.metalOpacity,
    shaderScale: METAL_BADGE_DEFAULTS.shaderScale,
    core: () => METAL_BADGE_DEFAULTS.core,
    gradient: METAL_BADGE_DEFAULTS.gradient,
    glow: METAL_BADGE_DEFAULTS.glow,
    textColor: '#323232',
  }
);

// Full-fill mask: the pill itself.
const mask: MaskFn = (ctx, w, h, dpr) => {
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, RADIUS * dpr);
  ctx.fill();
};

const boxStyle = computed<CSSProperties>(() => ({
  position: 'relative',
  width: `${W * props.scale}px`,
  height: `${H * props.scale}px`,
  borderRadius: `${RADIUS * props.scale}px`,
}));

const coreStyle = computed<CSSProperties>(() => ({
  ...LAYER,
  borderRadius: `${RADIUS * props.scale}px`,
  // Stops are relative to the ellipse radius, so 100% = its edge.
  background: `radial-gradient(ellipse ${props.core.size}% ${props.core.size}% at 50% 50%, rgba(255,255,255,1) ${props.core.r}%, rgba(255,255,255,0) ${Math.min(100, props.core.r + props.core.blur)}%)`,
  opacity: props.core.a,
}));

const washStyle = computed<CSSProperties>(() => ({
  ...LAYER,
  borderRadius: `${RADIUS * props.scale}px`,
  background: `linear-gradient(to bottom, rgba(255,255,255,${props.gradient}), rgba(255,255,255,0))`,
  boxShadow: shadowFor(props.scale, props.glow),
}));

const textStyle = computed<CSSProperties>(() => ({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  width: `${W * props.scale}px`,
  height: `${H * props.scale}px`,
  paddingLeft: `${PAD_X * props.scale}px`,
  paddingRight: `${PAD_X * props.scale}px`,
  font: `600 ${12.222 * props.scale}px/1.4 Inter, sans-serif`,
  color: props.textColor,
  letterSpacing: 0,
  whiteSpace: 'nowrap',
}));
</script>

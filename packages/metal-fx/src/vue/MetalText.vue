<!--
  Bare metal-filled text — the Pro badge's glyph treatment without the pill.

  MetalFx's `mask` paints the word with the same font and metrics as the live
  span, so layout and hit-testing stay DOM. The metal is composited over the
  live text, so `color` is the tone the shader blends onto — the design's own
  colour, not white. The canvas is lifted above the content layer and the glow
  (clipped to the glyphs) above that.
-->
<template>
  <MetalFx
    ref="fxRef"
    preset="chromatic"
    :theme="theme"
    :strength="strength * metalOpacity"
    :glow-gain="glowGain"
    :disable-glow="!glow"
    :mask="mask"
    :reflection-targets="reflectionTargets"
    :shader-scale="shaderScale"
    :border-radius="4"
    :style="{ background: 'transparent', borderRadius: '4px' }"
  >
    <span ref="textRef" :class="className" :style="textStyle" :aria-label="children">
      <slot>{{ children }}</slot>
    </span>
  </MetalFx>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import MetalFx from './MetalFx.vue';
import type { MetalFxExposed, MetalFxReflectionTarget, MetalFxTheme } from './types';
import type { MaskFn } from '../engine/renderer/core';
import { paintTextRun } from '../engine/textMask';
import { drawInnerShadow, ensureBareStyle, type TextInnerShadow } from './textInnerShadow';
import { METAL_TEXT_DEFAULTS } from './defaults';

const props = withDefaults(
  defineProps<{
    /** The word to fill. */
    children?: string;
    /** CSS `font` shorthand for the live span, e.g. `500 24px/1 Inter, sans-serif`. */
    font: string;
    /** Base text colour from the design; the metal composites over it. */
    color: string;
    strength?: number;
    theme?: MetalFxTheme;
    reflectionTargets?: ReadonlyArray<MetalFxReflectionTarget>;
    className?: string;
    /** Top-edge light rim inside the glyphs. Pass null to disable. */
    innerShadow?: TextInnerShadow | null;
    /** Halo on the glyphs. Off by default — the design has none. */
    glow?: boolean;
    /** Glow multiplier when `glow` is on. */
    glowGain?: number;
    /** How much metal shows over the base colour (0..1), multiplied with `strength`. */
    metalOpacity?: number;
    /** Zoom of the metal inside the glyphs. */
    shaderScale?: number;
  }>(),
  {
    children: '',
    strength: 1,
    theme: undefined,
    reflectionTargets: undefined,
    className: '',
    innerShadow: () => METAL_TEXT_DEFAULTS.innerShadow,
    glow: false,
    glowGain: METAL_TEXT_DEFAULTS.glowGain,
    metalOpacity: METAL_TEXT_DEFAULTS.metalOpacity,
    shaderScale: METAL_TEXT_DEFAULTS.shaderScale,
  }
);

const fxRef = ref<MetalFxExposed | null>(null);
const textRef = ref<HTMLSpanElement | null>(null);

const textStyle: CSSProperties = {
  font: props.font,
  color: props.color,
  letterSpacing: 0,
  whiteSpace: 'nowrap',
};

const mask: MaskFn = (ctx, _w, _h, dpr) => {
  const root = fxRef.value?.root;
  const t = textRef.value;
  if (root && t) paintTextRun(ctx, root, t, dpr);
};

onMounted(() => {
  ensureBareStyle();
  const root = fxRef.value?.root;
  root?.setAttribute('data-mfx-bare', '');
  const cv = root?.querySelector<HTMLCanvasElement>('canvas.metal-fx-canvas');
  if (cv) cv.style.zIndex = '6';
  const host = root?.querySelector<HTMLElement>('.metal-fx-glow-svg')?.parentElement;
  if (host) host.style.zIndex = '7';
});

// ── inner-shadow overlay ─────────────────────────────────────────────────
// Above the metal (6) and the glow (7), redrawn when fonts land or the box
// changes. Static otherwise.
let rimCanvas: HTMLCanvasElement | null = null;
let rimRaf = 0;
let ro: ResizeObserver | null = null;
let mql: MediaQueryList | null = null;
let alive = false;

function stopRim() {
  alive = false;
  ro?.disconnect();
  ro = null;
  cancelAnimationFrame(rimRaf);
  rimRaf = 0;
  mql?.removeEventListener('change', onDpr);
  mql = null;
  rimCanvas?.remove();
  rimCanvas = null;
}

function drawRim() {
  const root = fxRef.value?.root;
  const t = textRef.value;
  const sh = props.innerShadow;
  if (!alive || !root || !t || !sh || !rimCanvas) return;
  drawInnerShadow(rimCanvas, root, t, sh);
}

const onDpr = () => {
  if (!alive) return;
  drawRim();
  watchDpr();
};

function watchDpr() {
  mql?.removeEventListener('change', onDpr);
  mql =
    typeof window.matchMedia === 'function'
      ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      : null;
  mql?.addEventListener('change', onDpr);
}

function mountRim() {
  stopRim();
  const root = fxRef.value?.root;
  const sh = props.innerShadow;
  if (!root || !sh) return;

  alive = true;
  const cv = document.createElement('canvas');
  cv.className = 'metal-fx-text-rim';
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:8';
  root.appendChild(cv);
  rimCanvas = cv;

  drawRim();
  document.fonts?.ready.then(() => drawRim());
  ro = new ResizeObserver(() => drawRim());
  ro.observe(root);
  // Browser zoom changes the DPR without changing the CSS box, so the
  // ResizeObserver stays quiet; re-rasterise from a resolution query.
  watchDpr();
}

onMounted(mountRim);
watch(() => props.innerShadow, mountRim);
onBeforeUnmount(stopRim);
</script>

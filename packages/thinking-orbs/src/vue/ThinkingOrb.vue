<!--
  The ThinkingOrb component, Vue edition.

  One shared clock (performance.now) keeps every mounted orb in phase; each
  instance runs its own rAF loop but pauses automatically while offscreen
  (IntersectionObserver) or when the tab is hidden (visibilitychange).
  Reduced-motion users get a static representative frame that still follows
  the live theme.

  The geometry, presets and painter are imported from the framework-free
  engine, so this renders exactly what the React component renders — there is
  no second implementation of any mode.
-->
<template>
  <canvas
    ref="canvasEl"
    role="img"
    :aria-label="label"
    :style="canvasStyle"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue';
import { paintFrame, type OrbTint } from '../engine/core';
import { scaleCounts, scaleRadii } from '../engine/profiles';
import { MODE_FRAMES } from '../engine/registry';
import { resolvePreset } from '../presets';
import { attachGravity } from '../gravity';
import { useReducedMotion, useResolvedDark } from './theme';
import type { ThinkingOrbProps } from './types';

/** Parse a CSS color into an RGB triple for the tinted ink painter.
 *  Supports #rgb, #rrggbb and rgb()/rgba(); anything else -> no tint. */
function parseTint(color: string | undefined): OrbTint | undefined {
  if (!color) return undefined;
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.replace(/./g, (c) => c + c);
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const fn = color.trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (fn) return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]) };
  return undefined;
}

const LABELS: Record<string, string> = {
  working: 'Working…',
  searching: 'Searching…',
  solving: 'Solving…',
  listening: 'Listening…',
  connecting: 'Connecting…',
  weaving: 'Weaving…',
  composing: 'Composing…',
  breathing: 'Thinking…',
  shaping: 'Shaping…'
};

const props = withDefaults(defineProps<ThinkingOrbProps>(), {
  state: 'working',
  size: 64,
  theme: 'auto',
  speed: 1,
  paused: false,
  dots: 1,
  dotSize: 1
});

const attrs = useAttrs();
const canvasEl = ref<HTMLCanvasElement | null>(null);
const dark = useResolvedDark(() => props.theme, canvasEl);
const reduced = useReducedMotion();

/** `aria-label` may come from the consumer as a plain attribute; an explicit
 *  one always wins over the per-state default. */
const label = computed(() => (attrs['aria-label'] as string | undefined) ?? LABELS[props.state] ?? '');

const canvasStyle = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  display: 'block'
}));

/** Compare option objects by content so an inline template literal does not
 *  restart the render loop on every parent re-render (React does the same). */
const optsKey = computed(() => (props.opts ? JSON.stringify(props.opts) : ''));
const gravityKey = computed(() => (props.gravity ? JSON.stringify(props.gravity) : ''));

let teardown: (() => void) | null = null;
let gravityTeardown: (() => void) | null = null;

/** Build the draw loop for the current props. Returns its own cleanup. */
function run(): () => void {
  const canvas = canvasEl.value;
  if (!canvas) return () => {};

  const size = props.size;
  const dpr = Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const { mode, speed: baseSpeed, opts: presetOpts } = resolvePreset(props.state, size);
  // `dots` rescales every count knob of the resolved preset with the same
  // sqrt-paired scaler the presets themselves use, so density changes keep
  // the mode's balance. resolvePreset caches — never mutate its result.
  let opts = props.dots !== 1 ? scaleCounts(presetOpts, Math.max(0.1, props.dots)) : presetOpts;
  if (props.dotSize !== 1) opts = scaleRadii(opts, Math.max(0.1, props.dotSize));
  // raw overrides land last, over everything the preset and multipliers set
  if (props.opts) opts = { ...opts, ...props.opts };
  const frameFn = props.frame ?? MODE_FRAMES[mode];
  const tint = parseTint(props.color);
  const effSpeed = baseSpeed * props.speed;

  const frame = (tSec: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    paintFrame(ctx, frameFn(size, tSec, opts), dark.value, tint);
  };

  // reduced motion → one static, deterministic frame
  if (reduced.value) {
    frame(0.6);
    return () => {};
  }

  let raf = 0;
  let running = false;
  const loop = () => {
    frame((performance.now() / 1000) * effSpeed);
    if (running) raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (running || props.paused) return;
    running = true;
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  // draw at least one frame even when paused/offscreen
  frame((performance.now() / 1000) * effSpeed);

  // pause offscreen + on hidden tabs — free when not visible
  let visible = true;
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          if (visible && document.visibilityState !== 'hidden') start();
          else stop();
        })
      : null;
  io?.observe(canvas);
  const onVis = () => {
    if (document.visibilityState === 'hidden') stop();
    else if (visible) start();
  };
  document.addEventListener('visibilitychange', onVis);
  if (!io) start();

  return () => {
    stop();
    io?.disconnect();
    document.removeEventListener('visibilitychange', onVis);
  };
}

function restart() {
  teardown?.();
  teardown = run();
}

onMounted(() => {
  restart();
  const canvas = canvasEl.value;
  if (canvas && props.gravity) gravityTeardown = attachGravity(canvas, props.gravity);
});

watch(
  () => [
    props.state,
    props.size,
    props.speed,
    props.paused,
    props.color,
    props.dots,
    props.dotSize,
    dark.value,
    reduced.value,
    optsKey.value,
    props.frame
  ],
  restart
);

// Gravity attaches the canvas to the document-level tracker; compared by
// content so an inline options object does not re-attach on every update.
watch(gravityKey, () => {
  gravityTeardown?.();
  gravityTeardown = null;
  const canvas = canvasEl.value;
  if (!canvas || !props.gravity) return;
  gravityTeardown = attachGravity(canvas, props.gravity);
});

onBeforeUnmount(() => {
  teardown?.();
  teardown = null;
  gravityTeardown?.();
  gravityTeardown = null;
});
</script>

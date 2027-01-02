<!--
  One liquid item, Vue edition.

  Two modes, exactly as the React component:
  - mirrored (`effect="morph"` only): a wrapper whose box is measured into an
    SVG blob; content and blob are animated by ONE JS clock so they can never
    tear apart.
  - observed (anything past plain merge): the blob is registered with the
    group's ObserveEngine, which follows the child's rendered rect and runs the
    liquid dynamics.
-->
<template>
  <div
    v-if="!needsEngine"
    ref="wrapEl"
    :class="attrs.class"
    :style="wrapperStyle"
  >
    <slot />
  </div>
  <span
    v-else
    ref="hostEl"
    :class="attrs.class"
    :style="hostStyle"
  >
    <slot />
  </span>

  <Teleport v-if="portal" :to="portal">
    <template v-if="!needsEngine">
      <rect
        v-if="uniformRadius"
        ref="blobEl"
        :x="box.x"
        :y="box.y"
        :width="box.w"
        :height="box.h"
        :rx="rx"
        :style="blobStyle"
      />
      <path
        v-else
        ref="blobEl"
        :d="path"
        :style="blobStyle"
      />
    </template>
    <rect
      v-else
      ref="blobEl"
      :x="0"
      :y="0"
      :width="0"
      :height="0"
      :style="observedBlobStyle"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue';
import { useGooeyContext } from './context';
import {
  measureRadius,
  normalizeRadius,
  offsetTo,
  roundedRectPath,
  type BlobBox,
  type CornerRadii,
} from '../geometry';
import { EVOLVE_DEFAULTS, MOVE_DEFAULTS } from '../observer';
import type { EvolveOptions, MoveOptions } from '../observer';
import { easingFunction, resolveTransition, type Transition } from '../spring';
import { useReducedMotion } from './hooks';
import type { GooeyEffect } from './types';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    /** 'morph' (default) merges gooily; 'evolve' springs behind size changes;
     *  'move' lags a moving element. Anything past 'morph' runs on the engine. */
    effect?: GooeyEffect | GooeyEffect[];
    /** Tuning for effect="evolve". */
    evolve?: EvolveOptions;
    /** Tuning for effect="move". */
    move?: MoveOptions;
    /** Mirrored mode: translation applied to both the wrapper and its blob. */
    x?: number;
    y?: number;
    scale?: number;
    /** Mirrored mode: spring preset/config or `{ duration, ease }`. */
    transition?: Transition;
    /** Mirrored mode: transition delay in ms (stagger). */
    delay?: number;
    /** Observe mode: the blob follows the child's rendered rect. */
    observe?: boolean;
    /** Override the measured border-radius for the blob (px). */
    radius?: number | CornerRadii;
    /** Observe mode: shrink the blob by this many px on every side. */
    blobInset?: number;
    /** Observe mode: px the blob swells back out near a neighbour. */
    bridgeGrow?: number;
  }>(),
  {
    effect: 'morph',
    evolve: undefined,
    move: undefined,
    x: 0,
    y: 0,
    scale: 1,
    transition: 'smooth',
    delay: 0,
    observe: false,
    radius: undefined,
    blobInset: undefined,
    bridgeGrow: undefined,
  }
);

const attrs = useAttrs();
const ctx = useGooeyContext();
const portal = ctx.portal;
const reduced = useReducedMotion();

const toEffects = (effect: GooeyEffect | GooeyEffect[] | undefined): GooeyEffect[] =>
  Array.isArray(effect) ? effect : effect ? [effect] : [];

const needsEngine = computed(
  () => props.observe || toEffects(props.effect).some(e => e !== 'morph')
);

// ── rendered blobs ───────────────────────────────────────────────────────
const wrapEl = ref<HTMLDivElement | null>(null);
const hostEl = ref<HTMLSpanElement | null>(null);
const blobEl = ref<SVGGraphicsElement | null>(null);

const box = ref<BlobBox>({ x: 0, y: 0, w: 0, h: 0, r: [0, 0, 0, 0] });

const uniformRadius = computed(() => {
  const [tl, tr, br, bl] = box.value.r;
  return tl === tr && tr === br && br === bl;
});
// SVG clamps rx and ry independently, so a large radius on a wide short box
// (the `border-radius: 999px` pill idiom) would degenerate into an ellipse.
const rx = computed(() => Math.max(0, Math.min(box.value.r[0], Math.min(box.value.w, box.value.h) / 2)));
const path = computed(() => roundedRectPath(box.value.x, box.value.y, box.value.w, box.value.h, box.value.r));

const wrapperStyle = computed(() => ({
  display: 'inline-block' as const,
  ...((attrs.style as Record<string, string | number>) ?? {}),
  // `transform` is owned imperatively — the template must never render it, or
  // an update mid-flight would snap to the target.
  willChange: 'transform'
}));

const hostStyle = computed(() => ({
  display: 'contents' as const,
  ...((attrs.style as Record<string, string | number>) ?? {})
}));

const blobStyle = computed(() => ({
  transformBox: 'fill-box' as const,
  transformOrigin: 'center' as const,
  willChange: 'transform'
}));

const observedBlobStyle = computed(() => ({
  willChange: 'transform',
  // Dynamics scale (stretch / squash) about the blob's own centre.
  transformBox: 'fill-box' as const,
  transformOrigin: 'center' as const
}));

// ── mirrored mode ────────────────────────────────────────────────────────
const transitionKey = computed(() =>
  typeof props.transition === 'string' ? props.transition : JSON.stringify(props.transition ?? null)
);
const resolved = computed(() => resolveTransition(props.transition, reduced.value));

const sameBox = (a: BlobBox | null, b: BlobBox) =>
  !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.r.every((v, i) => v === b.r[i]);

let mirrorRO: ResizeObserver | null = null;

function measureMirrored() {
  const el = wrapEl.value;
  const group = ctx.getGroup();
  if (!el || !group) return;
  const base = offsetTo(el, group);
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const target = (el.firstElementChild as HTMLElement | null) ?? el;
  const r: CornerRadii =
    props.radius != null ? normalizeRadius(props.radius) : measureRadius(target, w, h);
  const next: BlobBox = { x: base.x, y: base.y, w, h, r };
  if (!sameBox(box.value, next)) box.value = next;
}

function observeMirrored() {
  mirrorRO?.disconnect();
  mirrorRO = null;
  const el = wrapEl.value;
  const group = ctx.getGroup();
  if (!el || !group) return;
  measureMirrored();
  mirrorRO = new ResizeObserver(measureMirrored);
  mirrorRO.observe(el);
  mirrorRO.observe(group);
}

// One clock for content and blob (see the comment in the template).
type Pose = { x: number; y: number; s: number };
let pose: Pose | null = null;
let mirrorRaf = 0;

function writeTransform(px: number, py: number, ps: number) {
  const t = `translate(${px}px, ${py}px)` + (ps !== 1 ? ` scale(${ps})` : '');
  if (wrapEl.value) wrapEl.value.style.transform = t;
  if (blobEl.value) blobEl.value.style.transform = t;
}

function runMirrorAnimation() {
  cancelAnimationFrame(mirrorRaf);
  const from = pose;
  const x = props.x;
  const y = props.y;
  const scale = props.scale;
  const { duration, easing } = resolved.value;
  if (!from || duration <= 0 || (from.x === x && from.y === y && from.s === scale)) {
    pose = { x, y, s: scale };
    writeTransform(x, y, scale);
    return;
  }
  // Retarget like a CSS transition: from the currently rendered value, full
  // duration. `delay` holds at the start value first (stagger).
  const f = { ...from };
  const ease = easingFunction(easing);
  const start = performance.now() + props.delay;
  const tick = (now: number) => {
    const p = Math.min(1, Math.max(0, (now - start) / duration));
    const e = ease(p);
    const cx = f.x + (x - f.x) * e;
    const cy = f.y + (y - f.y) * e;
    const cs = f.s + (scale - f.s) * e;
    pose = { x: cx, y: cy, s: cs };
    writeTransform(cx, cy, cs);
    if (p < 1) mirrorRaf = requestAnimationFrame(tick);
  };
  mirrorRaf = requestAnimationFrame(tick);
}

// ── observed mode ────────────────────────────────────────────────────────
const dynamics = computed(() => {
  const effects = toEffects(props.effect);
  return {
    evolve: effects.includes('evolve'),
    move: effects.includes('move'),
    evolveOpts: { ...EVOLVE_DEFAULTS, ...props.evolve },
    moveOpts: { ...MOVE_DEFAULTS, ...props.move },
  };
});

const effectKey = computed(() => {
  const d = dynamics.value;
  return (
    toEffects(props.effect).join(',') +
    (d.evolve ? JSON.stringify(d.evolveOpts) : '') +
    (d.move ? JSON.stringify(d.moveOpts) : '')
  );
});

const radiusKey = computed(() => (props.radius == null ? '' : JSON.stringify(props.radius)));

let detach: (() => void) | null = null;

function detachEngine() {
  detach?.();
  detach = null;
}

function attachEngine() {
  detachEngine();
  const host = hostEl.value;
  const blob = blobEl.value as SVGRectElement | null;
  const target = (host?.firstElementChild as HTMLElement | null) ?? null;
  if (!target || !blob) return;
  const d = dynamics.value;
  detach = ctx.engine.add({
    target,
    blob,
    radius: props.radius == null ? undefined : normalizeRadius(props.radius)[0],
    blobInset: props.blobInset,
    bridgeGrow: props.bridgeGrow,
    dynamics: d.evolve || d.move ? d : undefined,
  });
}

// ── lifecycle ────────────────────────────────────────────────────────────
onMounted(() => {
  if (needsEngine.value) {
    attachEngine();
  } else {
    observeMirrored();
    runMirrorAnimation();
  }
});

watch(needsEngine, () => {
  // Switching modes tears down the old wiring before the new one binds.
  detachEngine();
  mirrorRO?.disconnect();
  mirrorRO = null;
  cancelAnimationFrame(mirrorRaf);
  if (needsEngine.value) attachEngine();
  else {
    observeMirrored();
    runMirrorAnimation();
  }
});

watch([transitionKey, reduced], () => runMirrorAnimation());

watch(
  () => [props.x, props.y, props.scale, resolved.value.duration, resolved.value.easing, props.delay] as const,
  () => runMirrorAnimation()
);

watch(radiusKey, () => {
  if (needsEngine.value) attachEngine();
  else observeMirrored();
});

watch(effectKey, () => {
  if (needsEngine.value) attachEngine();
});

watch(
  () => [props.blobInset, props.bridgeGrow] as const,
  () => {
    if (needsEngine.value) attachEngine();
  }
);

onBeforeUnmount(() => {
  detachEngine();
  mirrorRO?.disconnect();
  mirrorRO = null;
  cancelAnimationFrame(mirrorRaf);
});
</script>

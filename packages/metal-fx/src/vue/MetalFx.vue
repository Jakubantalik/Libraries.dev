<script lang="ts">
// Module scope: the stylesheet and the loop ↔ glow bridge must exist before the
// first instance renders, exactly as the React entry does it.
import { ensureStylesInjected } from '../styles';
import { installGlowBridge } from './glowBridge';

ensureStylesInjected();
installGlowBridge();
</script>

<!--
  MetalFx, Vue edition.

  Wraps any element with an animated metallic ring driven by a single shared
  WebGL renderer. All visible instances share one offscreen GL canvas; each one
  composites a cropped/scaled copy onto its own 2D canvas with a rounded hole
  punched through the centre.

  The renderer, glow, rim, reflection and cursor-light engines are imported
  straight from the package — this file is only the binding.
-->
<template>
  <div
    v-if="!supported"
    ref="rootRef"
    v-bind="restAttrs"
    :class="fallbackClass"
    data-metal-fx-unsupported=""
    :style="fallbackStyle"
  >
    <slot />
  </div>
  <div
    v-else
    ref="rootRef"
    v-bind="restAttrs"
    :class="rootClass"
    :data-variant="variant"
    :data-shape="shape"
    :data-theme="resolvedTheme"
    :data-paused="paused ? 'true' : undefined"
    :data-normalize="normalizeHostStyles ? 'true' : 'false'"
    :style="wrapperStyle"
  >
    <canvas ref="canvasRef" class="metal-fx-canvas" :style="CANVAS_STYLE" />
    <div class="metal-fx-inner" aria-hidden="true" :style="INNER_STYLE" />
    <div ref="glowHostRef" aria-hidden="true" :style="glowHostStyle" />
    <div v-if="innerShadow" ref="rimHostRef" aria-hidden="true" :style="RIM_HOST_STYLE" />
    <div ref="contentRef" class="metal-fx-content">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watch, isRef, type CSSProperties } from 'vue';
import type { MetalFxInstance } from '../engine/renderer/core';
import {
  createInstance,
  destroyInstance,
  registerGlowInstance,
  setInstanceVisible,
  setSharedPreset,
  unregisterGlowInstance,
  updateInstance,
  refreshInstanceDpr,
} from '../engine/renderer/loop';
import {
  carryGlowState,
  injectGlow,
  updateGlowMask,
  type GlowHandles,
  type GlowOptions,
} from '../engine/glow/glow';
import { attachCursorLight, detachCursorLight } from '../engine/cursor/light';
import { RIM_DEFAULTS, injectRim, removeRim, updateRim, type RimHandles, type RimOptions } from '../engine/rim';
import { subscribeGlowConfig } from '../engine/glow/config';
import { addReflectionTarget, removeReflectionTarget } from '../engine/reflection/paint';
import { isMetalFxSupported } from '../engine/renderer/core';
import { scheduleReflectionPaint } from '../engine/reflection/reflectionScheduler';
import { glowHandlesMap, exposeGlowDebug } from './glowBridge';
import { useResolvedTheme } from './useResolvedTheme';
import type { MetalFxProps } from './types';

defineOptions({ inheritAttrs: false });

// Hoisted to avoid allocating new objects on every render.
const CANVAS_STYLE: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const INNER_STYLE: CSSProperties = { position: 'absolute', inset: 3 };
const GLOW_HOST_STYLE: CSSProperties = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  zIndex: 3,
  borderRadius: 'inherit',
};
// Rim sits above the metal and the glow, below the content.
const RIM_HOST_STYLE: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 };

const props = withDefaults(defineProps<MetalFxProps>(), {
  variant: 'button',
  preset: 'chromatic',
  theme: 'auto',
  strength: 1,
  glowGain: 1,
  paused: false,
  borderRadius: undefined,
  normalizeHostStyles: true,
  reflectionTargets: undefined,
  disableGlow: false,
  innerShadow: undefined,
  shaderScale: undefined,
  ringCssPx: undefined,
  scale: 1,
  mask: undefined,
  glowMode: 'mask',
  className: '',
  style: undefined,
});

const attrs = useAttrs();
const restAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

// DOM refs — rootRef / canvasRef / glowHostRef / contentRef are for direct DOM
// access; instanceRef and the handle refs hold engine objects that must survive
// re-renders, so they are plain variables, not reactive state.
const rootRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const glowHostRef = ref<HTMLDivElement | null>(null);
const rimHostRef = ref<HTMLDivElement | null>(null);
const contentRef = ref<HTMLDivElement | null>(null);

let instance: MetalFxInstance | null = null;
let glowHandles: GlowHandles | null = null;
let rimHandles: RimHandles | null = null;
let initialWrapperRadius = 0;

// The glow callback reads the theme through this live box, so it never closes
// over a stale value and never needs a re-render.
const themeRef: { current: 'dark' | 'light' } = { current: 'dark' };

const ready = ref(false);
const resolvedTheme = useResolvedTheme(() => props.theme);
// No WebGL2 → no engine. Everything below bails on this and the render falls
// through to the plain child so the button is never lost.
const supported = isMetalFxSupported();

const shape = computed<'pill' | 'circle'>(() => (props.variant === 'circle' ? 'circle' : 'pill'));
const glowEnabled = computed(() => !props.disableGlow);

const rootClass = computed(() =>
  props.className ? `metal-fx-root ${props.className}` : 'metal-fx-root'
);
const fallbackClass = computed(() =>
  props.className ? `metal-fx-fallback ${props.className}` : 'metal-fx-fallback'
);

const glowHostStyle = computed(() => ({
  ...GLOW_HOST_STYLE,
  display: glowEnabled.value ? undefined : 'none',
}));

const wrapperStyle = computed<CSSProperties>(() => ({
  ...((attrs.style as CSSProperties) ?? props.style ?? {}),
  '--mfx-strength': String(Math.min(1, Math.max(0, props.strength))),
  opacity: ready.value ? 1 : 0,
  visibility: ready.value ? 'visible' : 'hidden',
  transition: ready.value ? 'opacity 0.15s ease-out' : 'none',
} as CSSProperties));

const fallbackStyle = computed<CSSProperties>(() => ({
  display: 'inline-flex',
  ...((attrs.style as CSSProperties) ?? props.style ?? {}),
}));

function resolveRadius(w: number, h: number): number {
  // variant='circle' is the user's explicit promise that the wrapped element
  // should render as a circle. Always pick min(w,h)/2 so the engine produces a
  // true circle even when the child's CSS border-radius is read in a different
  // coordinate space than the bounding rect (the `zoom: 2` failure mode).
  if (shape.value === 'circle') return Math.min(w, h) / 2;

  const raw =
    typeof props.borderRadius === 'number'
      ? props.borderRadius
      : (() => {
          const childEl = contentRef.value?.firstElementChild as HTMLElement | null;
          if (childEl) {
            const parsed = parseFloat(getComputedStyle(childEl).borderTopLeftRadius);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
          }
          return initialWrapperRadius;
        })();
  return Math.min(raw, Math.min(w, h) / 2);
}

function measure() {
  const root = rootRef.value;
  if (!root) return { cssWidth: 1, cssHeight: 1, cornerRadius: 0 };
  const rect = root.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.round(rect.width));
  const cssHeight = Math.max(1, Math.round(rect.height));
  return { cssWidth, cssHeight, cornerRadius: resolveRadius(cssWidth, cssHeight) };
}

function glowMaskData(w: number, h: number): Pick<GlowOptions, 'samplePoints' | 'maskDataUrl'> {
  if (!props.mask || props.glowMode === 'ring') return {};
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const g = c.getContext('2d');
  if (!g || !props.mask) return {};
  g.fillStyle = '#fff';
  props.mask(g, c.width, c.height, dpr);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const pts: Array<{ x: number; y: number }> = [];
  const step = Math.max(1, Math.round(2 * dpr)); // ~2 CSS px grid
  for (let y = step >> 1; y < c.height; y += step) {
    for (let x = step >> 1; x < c.width; x += step) {
      if (d[(y * c.width + x) * 4 + 3] > 128) pts.push({ x: x / dpr, y: y / dpr });
    }
  }
  return { samplePoints: pts, maskDataUrl: c.toDataURL('image/png') };
}

function rimOpts(): RimOptions | null {
  if (!props.innerShadow) return null;
  return props.innerShadow === true ? RIM_DEFAULTS : { ...RIM_DEFAULTS, ...props.innerShadow };
}

// ── the engine lifecycle ─────────────────────────────────────────────────
// One mount per `shape`: the React version re-runs its layout effect when the
// shape flips, because the instance's `kind` is fixed at creation.
let teardown: (() => void) | null = null;

function rebuildGlow(dims: { cssWidth: number; cssHeight: number; cornerRadius: number }) {
  const host = glowHostRef.value;
  if (!host) return;
  const prev = glowHandles;
  host.innerHTML = '';
  glowHandles = injectGlow(host, {
    width: dims.cssWidth,
    height: dims.cssHeight,
    cornerRadius: dims.cornerRadius,
    kind: shape.value,
    scale: props.scale,
    ...glowMaskData(dims.cssWidth, dims.cssHeight),
  });
  // A rebuild is a fresh, invisible glow. Carry the old one's state over so a
  // resize doesn't read as "the glow vanished, then came back elsewhere".
  if (prev) carryGlowState(prev, glowHandles);
  if (instance && glowHandles) glowHandlesMap.set(instance, { handles: glowHandles, themeRef });
}

function rebuildRim(dims: { cssWidth: number; cssHeight: number; cornerRadius: number }) {
  const host = rimHostRef.value;
  removeRim(rimHandles);
  rimHandles = null;
  const o = rimOpts();
  if (!host || !instance || !o) return;
  rimHandles = injectRim(
    host,
    {
      width: dims.cssWidth,
      height: dims.cssHeight,
      cornerRadius: dims.cornerRadius,
      kind: shape.value,
      ring: instance.ringCssPx,
    },
    o
  );
}

function mountEngine(): (() => void) {
  const canvas = canvasRef.value;
  const root = rootRef.value;
  const glowHost = glowHostRef.value;
  if (!canvas || !root || !supported) return () => {};

  const computedStyle = getComputedStyle(root);
  const parsed = parseFloat(computedStyle.borderTopLeftRadius);
  initialWrapperRadius = Number.isFinite(parsed) ? parsed : 0;

  const initial = measure();
  instance = createInstance({
    onComposite: () => {
      if (instance && glowHandles) updateGlowMask(glowHandles, instance.deform);
      if (instance && rimHandles) updateRim(rimHandles, instance.deform);
    },
    hostCanvas: canvas,
    cssWidth: initial.cssWidth,
    cssHeight: initial.cssHeight,
    cornerRadius: initial.cornerRadius,
    kind: shape.value,
    paused: props.paused,
    shaderScale: props.shaderScale,
    ringCssPx: props.ringCssPx,
    scale: props.scale,
    mask: props.mask ?? null,
    onFirstCopy: () => {
      ready.value = true;
    },
  });
  root.style.setProperty('--mfx-radius', `${initial.cornerRadius}px`);
  root.style.borderRadius = `${initial.cornerRadius}px`;

  if (glowHost) {
    glowHandles = injectGlow(glowHost, {
      width: initial.cssWidth,
      height: initial.cssHeight,
      cornerRadius: initial.cornerRadius,
      kind: shape.value,
      scale: props.scale,
      ...glowMaskData(initial.cssWidth, initial.cssHeight),
    });
  }

  rebuildRim(initial);

  let resizeRaf = 0;
  // Last dimensions the glow was built for. ResizeObserver fires on any box
  // change — including ones that leave the size identical (re-layout, font
  // load, a parent's transform) — and rebuilding the glow for those restarts
  // it from invisible, which reads as the halo blinking out with no fade.
  let builtW = initial.cssWidth;
  let builtH = initial.cssHeight;
  let builtR = initial.cornerRadius;

  const ro = new ResizeObserver(() => {
    if (resizeRaf !== 0) return;
    // Coalesce multiple resize events within the same frame.
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      const next = measure();
      if (!instance) return;
      const same =
        Math.abs(next.cssWidth - builtW) < 0.5 &&
        Math.abs(next.cssHeight - builtH) < 0.5 &&
        Math.abs(next.cornerRadius - builtR) < 0.5;
      if (same) return;
      builtW = next.cssWidth;
      builtH = next.cssHeight;
      builtR = next.cornerRadius;
      updateInstance(instance, {
        cssWidth: next.cssWidth,
        cssHeight: next.cssHeight,
        cornerRadius: next.cornerRadius,
      });
      root.style.setProperty('--mfx-radius', `${next.cornerRadius}px`);
      root.style.borderRadius = `${next.cornerRadius}px`;
      rebuildGlow(next);
      rebuildRim(next);
    });
  });
  ro.observe(root);

  // Browser zoom changes the DPR but not the CSS box, so the observer above
  // stays quiet and every raster would stay at the old resolution. A resolution
  // query fires once per DPR change; re-arm it for the new value each time.
  let dprMql: MediaQueryList | null = null;
  const onDpr = () => {
    if (instance && refreshInstanceDpr(instance)) {
      const next = measure();
      rebuildGlow(next);
      rebuildRim(next);
    }
    watchDpr();
  };
  const watchDpr = () => {
    dprMql?.removeEventListener('change', onDpr);
    dprMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
        : null;
    dprMql?.addEventListener('change', onDpr);
  };
  watchDpr();

  // Glow markup params (stroke widths, blurs, blob lengths) are baked into the
  // SVG, so a live config change to one of them means a rebuild. Runtime params
  // are read per-frame and need nothing here.
  const unsubGlow = subscribeGlowConfig(markupChanged => {
    if (markupChanged && instance) rebuildGlow(measure());
  });

  // Skip GL compositing for off-screen instances — the loop checks inst.visible
  // before copying, so hidden instances cost nothing per frame.
  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      entries => {
        if (!instance) return;
        for (const e of entries) setInstanceVisible(instance, e.isIntersecting);
      },
      { rootMargin: '64px' }
    );
    io.observe(root);
  }

  if (instance && glowHandles) {
    glowHandlesMap.set(instance, { handles: glowHandles, themeRef });
    registerGlowInstance(instance);
  }
  attachCursorLight();
  exposeGlowDebug();

  return () => {
    detachCursorLight();
    removeRim(rimHandles);
    rimHandles = null;
    ro.disconnect();
    dprMql?.removeEventListener('change', onDpr);
    io?.disconnect();
    unsubGlow();
    if (resizeRaf !== 0) cancelAnimationFrame(resizeRaf);
    if (instance) {
      glowHandlesMap.delete(instance);
      unregisterGlowInstance(instance);
      destroyInstance(instance);
    }
    instance = null;
    glowHandles = null;
    if (glowHost) glowHost.innerHTML = '';
  };
}

function remount() {
  teardown?.();
  teardown = mountEngine();
}

onMounted(() => {
  themeRef.current = resolvedTheme.value;
  remount();
});

onBeforeUnmount(() => {
  teardown?.();
  teardown = null;
});

// ── prop → engine sync ───────────────────────────────────────────────────
watch(
  () => [props.preset, resolvedTheme.value] as const,
  ([preset, theme]) => {
    if (supported) setSharedPreset(preset, theme);
  },
  { immediate: true }
);

watch(
  () => props.mask,
  m => {
    if (instance) updateInstance(instance, { mask: m ?? null });
  }
);

// `paused` is per-instance: it freezes only this instance's 2D canvas while the
// shared GL loop keeps running for any other unpaused instance.
watch(
  () => props.paused,
  paused => {
    if (instance) updateInstance(instance, { paused });
  }
);

// Re-sync optional shader/ring/scale overrides if they change at runtime.
watch(
  () => [props.shaderScale, props.ringCssPx, props.scale] as const,
  ([shaderScale, ringCssPx, scale]) => {
    if (!instance) return;
    const patch: Record<string, number> = {};
    if (shaderScale !== undefined) patch.shaderScale = shaderScale;
    if (ringCssPx !== undefined) patch.ringCssPx = ringCssPx;
    if (scale !== undefined) patch.scale = scale;
    if (Object.keys(patch).length > 0) updateInstance(instance, patch);
  }
);

// strength=1 maps directly to a full-opacity composite for every variant.
// Per-preset toning lives in `shaderOpacity` inside each PresetMode, not here.
watch(
  () => [props.strength, props.glowGain, props.variant] as const,
  ([strength, glowGain]) => {
    if (!instance) return;
    updateInstance(instance, {
      opacityMul: Math.max(0, Math.min(1, strength)),
      glowGain: Math.max(0, glowGain),
    });
  }
);

// Separate from the main lifecycle so borderRadius / theme / variant changes
// re-sync the radius without destroying and recreating the instance.
watch(
  () => [props.borderRadius, resolvedTheme.value, props.variant] as const,
  () => {
    const root = rootRef.value;
    if (!root || !instance) return;
    const cornerRadius = resolveRadius(instance.cssWidth, instance.cssHeight);
    updateInstance(instance, { cornerRadius });
    root.style.setProperty('--mfx-radius', `${cornerRadius}px`);
    root.style.borderRadius = `${cornerRadius}px`;
  }
);

// A shape flip changes the instance's `kind`, which is fixed at creation, so
// the whole engine is rebuilt.
watch(shape, () => remount());

// ── proximity reflections (dark mode only) ───────────────────────────────
function liveTargets(): Array<{ el: HTMLElement; strength: number }> {
  const list = props.reflectionTargets ?? [];
  const out: Array<{ el: HTMLElement; strength: number }> = [];
  for (const r of list) {
    const targetRef = isRef(r) ? r : r.ref;
    const strength = isRef(r) ? 1 : (r.strength ?? 1);
    if (targetRef.value) out.push({ el: targetRef.value, strength });
  }
  return out;
}

watch(
  () => [props.reflectionTargets, resolvedTheme.value] as const,
  () => {
    const root = rootRef.value;
    if (!instance || !root || !props.reflectionTargets || resolvedTheme.value !== 'dark') return;
    instance.onAfterFrame = scheduleReflectionPaint;
    const live = liveTargets();
    for (const { el, strength } of live) addReflectionTarget(el, instance, root, strength);
    return () => {
      if (instance) instance.onAfterFrame = undefined;
      for (const { el } of live) removeReflectionTarget(el);
    };
  }
);

watch(
  () => resolvedTheme.value,
  theme => {
    themeRef.current = theme;
  }
);

defineExpose({
  get root() {
    return rootRef.value;
  },
  get canvas() {
    return canvasRef.value;
  },
  get content() {
    return contentRef.value;
  },
});
</script>

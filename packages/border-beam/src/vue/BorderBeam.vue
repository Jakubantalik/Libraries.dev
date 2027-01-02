<!--
  BorderBeam, Vue edition.

  Same effect, same generated stylesheet, same state machine as the React
  component: the beam is CSS (glow) or a canvas (dither), and this file is the
  binding that drives them. Nothing about the look is re-implemented here —
  `styles.ts`, `pulseDriver.ts` and `dither/` are imported straight from the
  package, so the two builds cannot drift.

  Attrs (`class`, `style`, `id`, listeners) fall through to the wrapper, as
  they do on the React component.
-->
<template>
  <div
    ref="root"
    v-bind="restAttrs"
    :data-beam="id"
    :data-look="isDither ? 'dither' : undefined"
    :data-active="isActive && !isFading ? '' : undefined"
    :data-fading="isFading ? '' : undefined"
    :data-paused="isActive && !isFading && !isVisible ? '' : undefined"
    :class="[attrs.class, className]"
    :style="mergedStyle"
    @animationend="handleAnimationEnd"
  >
    <slot />
    <div v-if="!isDither" data-beam-bloom />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, useId, watch, type CSSProperties } from 'vue';
import type { BorderBeamMood } from '../types';
import { generateBeamCSS, getPulseDriverConfig, sizePresets, sizeThemePresets } from '../styles';
import { registerPulseInstance } from '../pulseDriver';
import type { BorderBeamProps } from './types';

defineOptions({ inheritAttrs: false });

/** A mood, or a Mood recognition reading, as how far each mood's look is in. */
function moodTarget(mood: BorderBeamMood | undefined) {
  const name = mood && typeof mood === 'object' ? mood.mood : mood;
  const raw = mood && typeof mood === 'object' && typeof mood.reaction === 'number' ? mood.reaction : 1;
  const amount = Math.max(0, Math.min(1, raw));
  if (name === 'frustrated') return { confused: 0, frustrated: amount };
  if (name === 'confused' || name === 'lost') return { confused: amount, frustrated: 0 };
  return { confused: 0, frustrated: 0 };
}

const props = withDefaults(defineProps<BorderBeamProps>(), {
  size: 'md',
  look: 'glow',
  done: false,
  success: null,
  colorVariant: 'colorful',
  theme: 'dark',
  staticColors: false,
  active: true,
  hueRange: 30,
  glowSize: 1,
  strength: 1,
  className: ''
});

const attrs = useAttrs();
const id = `beam-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

// ── attrs split: class/style are bound deliberately, everything else passes
// through (React spreads the same way). ──────────────────────────────────
const restAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

// ── system theme ─────────────────────────────────────────────────────────
const systemTheme = ref<'dark' | 'light'>(
  typeof window === 'undefined' || !window.matchMedia
    ? 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
);

const onSystemTheme = (e: MediaQueryListEvent) => {
  systemTheme.value = e.matches ? 'dark' : 'light';
};

const resolvedTheme = computed<'dark' | 'light'>(() =>
  props.theme === 'auto' ? systemTheme.value : props.theme
);

// ── state machine ────────────────────────────────────────────────────────
// Done, the glow simply goes out; the dither plays its done moment.
const wantActive = computed(() => props.active && (props.look === 'dither' || !props.done));

const isActive = ref(wantActive.value);
const isFading = ref(false);
const isVisible = ref(true);
const detectedRadius = ref<number | null>(null);
const pulseGlowScale = ref({ x: 1, y: 1 });

const isDither = computed(() => props.look === 'dither');
const isPulse = computed(() => props.size === 'pulse-inner' || props.size === 'pulse-outside');

watch(wantActive, want => {
  if (want && !isActive.value && !isFading.value) isActive.value = true;
  else if (!want && isActive.value && !isFading.value) isFading.value = true;
});

// ── measure the wrapped element ──────────────────────────────────────────
const root = ref<HTMLDivElement | null>(null);

let radiusObserver: MutationObserver | null = null;
let resizeObserver: ResizeObserver | null = null;
let intersectionObserver: IntersectionObserver | null = null;

function detectRadius() {
  if (props.borderRadius != null) return;
  const el = root.value;
  if (!el) return;
  const child = el.firstElementChild as HTMLElement | null;
  if (!child) return;
  const raw = parseFloat(getComputedStyle(child).borderTopLeftRadius);
  if (!Number.isNaN(raw) && raw > 0) detectedRadius.value = raw;
}

// Pulse Outside glow geometry is authored in fixed pixels for a reference
// element (~350x140). Measure the actual element and scale the glow per-axis
// so the halo follows whatever it is applied to.
const REF_WIDTH = 350;
const REF_HEIGHT = 140;
const MIN_SCALE = 0.35;
const MAX_SCALE = 4;
const clampScale = (v: number) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, v));

function measurePulseGlow() {
  if (props.size !== 'pulse-outside') {
    if (pulseGlowScale.value.x !== 1 || pulseGlowScale.value.y !== 1) {
      pulseGlowScale.value = { x: 1, y: 1 };
    }
    return;
  }
  const child = root.value?.firstElementChild as HTMLElement | null;
  if (!child) return;
  const rect = child.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = +clampScale(rect.width / REF_WIDTH).toFixed(3);
  const y = +clampScale(rect.height / REF_HEIGHT).toFixed(3);
  if (pulseGlowScale.value.x !== x || pulseGlowScale.value.y !== y) {
    pulseGlowScale.value = { x, y };
  }
}

onMounted(() => {
  const el = root.value;
  if (!el) return;

  // Radius detection: first paint, then re-detect when the child is swapped
  // in (stylesheets can land after mount).
  detectRadius();
  radiusObserver = new MutationObserver(detectRadius);
  radiusObserver.observe(el, { childList: true, subtree: false });

  // Offscreen instances stop painting without changing their logical state,
  // so onActivate/onDeactivate never fire for a scroll.
  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver(
      entries => {
        for (const entry of entries) isVisible.value = entry.isIntersecting;
      },
      { rootMargin: '256px' }
    );
    intersectionObserver.observe(el);
  }

  measurePulseGlow();
});

watch(
  () => props.size,
  () => {
    measurePulseGlow();
    resizeObserver?.disconnect();
    resizeObserver = null;
  }
);

watch(
  () => props.borderRadius,
  () => detectRadius()
);

// The pulse halo is sized from the child's rendered box, so track resizes.
watch(
  () => root.value?.firstElementChild,
  child => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (!child || typeof ResizeObserver === 'undefined') return;
    resizeObserver = new ResizeObserver(measurePulseGlow);
    resizeObserver.observe(child as HTMLElement);
    measurePulseGlow();
  }
);

onBeforeUnmount(() => {
  radiusObserver?.disconnect();
  resizeObserver?.disconnect();
  intersectionObserver?.disconnect();
  radiusObserver = null;
  resizeObserver = null;
  intersectionObserver = null;
});

// ── resolved numbers ─────────────────────────────────────────────────────
const themeConfig = computed(() => sizeThemePresets[props.size][resolvedTheme.value]);
const sizeConfig = computed(() => sizePresets[props.size]);

const finalBorderRadius = computed(
  () => props.borderRadius ?? detectedRadius.value ?? sizeConfig.value.borderRadius
);
const finalDuration = computed(
  () => props.duration ?? (props.size === 'line' ? 3.1 : isPulse.value ? 2.3 : 1.96)
);
const finalSaturation = computed(() => props.saturation ?? themeConfig.value.saturation);
const finalBrightness = computed(() => props.brightness ?? themeConfig.value.brightness ?? 1.3);
const finalHueRange = computed(() =>
  props.size === 'line' ? Math.min(props.hueRange, 13) : props.hueRange
);
const finalStaticColors = computed(() => (props.colorVariant === 'mono' ? true : props.staticColors));

const cssStyles = computed(() =>
  // The dither draws on canvases of its own: the wrapper only holds them.
  isDither.value
    ? `[data-beam="${id}"] {\n  position: relative;\n  border-radius: ${finalBorderRadius.value}px;\n  isolation: isolate;\n  overflow: ${props.size === 'pulse-outside' || props.success ? 'visible' : 'hidden'};\n}`
    : generateBeamCSS({
        id,
        borderRadius: finalBorderRadius.value,
        borderWidth: sizeConfig.value.borderWidth,
        duration: finalDuration.value,
        strokeOpacity: themeConfig.value.strokeOpacity,
        innerOpacity: themeConfig.value.innerOpacity,
        bloomOpacity: themeConfig.value.bloomOpacity,
        innerShadow: themeConfig.value.innerShadow,
        size: props.size,
        colorVariant: props.colorVariant,
        staticColors: finalStaticColors.value,
        brightness: finalBrightness.value,
        saturation: finalSaturation.value,
        hueRange: finalHueRange.value,
        theme: resolvedTheme.value,
        hairlineOpacity: themeConfig.value.hairlineOpacity,
        glowSize: props.glowSize
      })
);

// ── the generated stylesheet ─────────────────────────────────────────────
let styleEl: HTMLStyleElement | null = null;

function applyCss() {
  if (typeof document === 'undefined') return;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.setAttribute('data-beam-style', id);
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = props.css
    ? `${cssStyles.value}\n${props.css.split('{id}').join(id)}`
    : cssStyles.value;
}

onMounted(applyCss);
watch(cssStyles, applyCss);

// ── the wrapper's inline style ───────────────────────────────────────────
const mergedStyle = computed<CSSProperties>(() => {
  const style: Record<string, string | number> = {
    ...((attrs.style as CSSProperties) ?? {}),
    '--beam-strength': Math.max(0, Math.min(1, props.strength))
  };
  if (props.size === 'pulse-outside') {
    style['--pulse-glow-sx'] = pulseGlowScale.value.x;
    style['--pulse-glow-sy'] = pulseGlowScale.value.y;
  }
  return style as CSSProperties;
});

// ── animationend ─────────────────────────────────────────────────────────
function handleAnimationEnd(event: AnimationEvent) {
  const name = event.animationName;
  if (name.includes('fade-out')) {
    isActive.value = false;
    isFading.value = false;
    props.onDeactivate?.();
  } else if (name.includes('fade-in')) {
    props.onActivate?.();
  }
  props.onAnimationEnd?.(event);
}

// ── the dither look ──────────────────────────────────────────────────────
// Loaded on first use (the glow never pays for it), rebuilt as props change
// and eased between moods.
type DitherController = import('../dither').DitherController;

let dither: DitherController | null = null;
let ditherTimer: ReturnType<typeof setTimeout> | undefined;
let ditherGeneration = 0;

const ditherConfig = computed(() => ({
  size: props.size,
  theme: resolvedTheme.value,
  colorVariant: props.colorVariant,
  strength: props.strength,
  duration: props.duration,
  done: props.done,
  success: props.success ?? null
}));

const mood = computed(() => moodTarget(props.mood));
const ditherOn = computed(() => isDither.value && isActive.value && !isFading.value);

/**
 * Turn the dither on or off.
 *
 * Deliberately a function rather than a bare `watch`: `ditherOn` is already
 * true on the first frame, and a watcher without `immediate` never fires for
 * the value it starts on — which left the canvas look permanently blank.
 */
function syncDither(on: boolean) {
  const el = root.value;
  const generation = ++ditherGeneration;
  dither?.destroy();
  dither = null;
  clearTimeout(ditherTimer);
  if (!on || !el) return;

  // The generation guard drops a module that resolves after the instance has
  // already been turned off (or unmounted).
  import('../dither').then(({ createDither }) => {
    if (generation !== ditherGeneration) return;
    dither = createDither(el, ditherConfig.value, mood.value);
    // The engine fades in over 0.6 s, as the glow does.
    ditherTimer = setTimeout(() => props.onActivate?.(), 600);
  });
}

watch(ditherOn, syncDither);

// The first frame counts too: a beam that mounts already active never crosses
// `false → true`, so the watcher alone would leave it blank.
onMounted(() => syncDither(ditherOn.value));

watch(ditherConfig, config => dither?.update(config));
watch(mood, target => dither?.setMood(target));

// Turned off: the dither has no fade-out animation to end on, so it settles here.
watch(isFading, fading => {
  if (!isDither.value || !fading) return;
  isActive.value = false;
  isFading.value = false;
  props.onDeactivate?.();
});

onBeforeUnmount(() => {
  ditherGeneration++;
  clearTimeout(ditherTimer);
  dither?.destroy();
  dither = null;
});

// ── pulse breathing driver ───────────────────────────────────────────────
const driverConfig = computed(() =>
  isPulse.value && !isDither.value
    ? getPulseDriverConfig(
        props.size,
        resolvedTheme.value,
        finalDuration.value,
        finalHueRange.value,
        finalStaticColors.value,
        id
      )
    : null
);

let detachPulse: (() => void) | null = null;

function stopPulse() {
  detachPulse?.();
  detachPulse = null;
}

/** Attach or drop the pulse breathing driver. Called from the watcher AND from
 *  mount: the pulse presets are already active on the first frame, so a bare
 *  watcher would never start them. */
function syncPulse() {
  stopPulse();
  const config = driverConfig.value;
  const el = root.value;
  if (!config || !el) return;
  if (!(isActive.value || isFading.value) || !isVisible.value) return;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  detachPulse = registerPulseInstance(el, config);
}

watch(
  () => [driverConfig.value, isActive.value, isFading.value, isVisible.value] as const,
  syncPulse
);

// Same reason as the dither: a pulse beam mounts already breathing.
onMounted(syncPulse);

onMounted(() => {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener('change', onSystemTheme);
});

onBeforeUnmount(() => {
  stopPulse();
  styleEl?.remove();
  styleEl = null;
  window.matchMedia?.('(prefers-color-scheme: dark)')?.removeEventListener('change', onSystemTheme);
});
</script>

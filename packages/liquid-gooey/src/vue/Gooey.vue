<!--
  The gooey group, Vue edition: renders the silhouette SVG layer (goo filter +
  shadow chain) behind its children. Children stay crisp; `<Liquid.Item>`
  mirrors each piece's geometry into the liquid layer.

  Filters run on SVG content — not CSS `url()` filters on HTML — because that is
  the one variant WebKit renders correctly and promotes properly.
-->
<template>
  <div
    ref="groupEl"
    v-bind="restAttrs"
    :class="attrs.class"
    :style="rootStyle"
  >
    <!-- zIndex -1 inside the isolated group: the liquid paints above the group's
         own background but below every child, positioned or not. -->
    <svg
      aria-hidden="true"
      focusable="false"
      data-gooey-svg=""
      :style="svgStyle"
    >
      <defs>
        <!-- A custom primitive string REPLACES the goo chain, so the two forms
             are separate elements: `v-html` cannot share a node with children. -->
        <filter
          v-if="customFilter"
          :id="filterId"
          filterUnits="userSpaceOnUse"
          :x="-pad"
          :y="-pad"
          :width="size.w + pad * 2"
          :height="size.h + pad * 2"
          colorInterpolationFilters="sRGB"
          v-html="customFilter"
        />
        <filter
          v-else
          :id="filterId"
          filterUnits="userSpaceOnUse"
          :x="-pad"
          :y="-pad"
          :width="size.w + pad * 2"
          :height="size.h + pad * 2"
          colorInterpolationFilters="sRGB"
        >
          <FilterPrimitives
            :blur="blur"
            :contrast="contrast"
            :shadows="svgShadows"
            :waviness="waviness"
            :waviness-freq="wavinessFreq"
          />
        </filter>
      </defs>
      <g
        :id="`${filterId}-sil`"
        ref="portalEl"
        :filter="`url(#${filterId})`"
        :style="{ fill }"
      />
    </svg>

    <slot />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useAttrs, watch } from 'vue';
import { ObserveEngine } from '../observer';
import { parseShadow } from '../shadow';
import FilterPrimitives from './FilterPrimitives.vue';
import { provideGooey, type GooeyContextValue } from './context';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    /** Goo blur sigma in px — how far apart pieces start bridging. */
    blur?: number;
    /** Alpha-contrast slope — how sharp the liquid edge is. */
    contrast?: number;
    /** Fill of the liquid surface. Any CSS color, `var()` welcome. */
    fill?: string;
    /** `box-shadow` syntax, rendered on the MERGED silhouette. */
    shadow?: string;
    /** Extra filter-region slack in px for blobs travelling outside the box. */
    filterPadding?: number;
    /** Max px the liquid boundary undulates. */
    waviness?: number;
    /** Noise frequency of the undulation. */
    wavinessFreq?: number;
    /** Escape hatch: raw SVG filter primitives replacing the goo chain. */
    filter?: string;
  }>(),
  {
    blur: 6,
    contrast: 18,
    fill: '#fff',
    shadow: undefined,
    filterPadding: 24,
    waviness: 0,
    wavinessFreq: 0.018,
    filter: undefined
  }
);

const attrs = useAttrs();
const restAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

const groupEl = ref<HTMLDivElement | null>(null);
const portalEl = ref<SVGGElement | null>(null);
const size = reactive({ w: 0, h: 0 });

const filterId = `gooey-${Math.random().toString(36).slice(2, 10)}`;
const shadows = computed(() => parseShadow(props.shadow));

// One engine per group; it owns the rAF loop and the per-item bookkeeping.
// It reads the group element lazily, exactly as the React root passes
// `() => groupRef.current`.
const engine = new ObserveEngine(() => groupEl.value);

/** The `filter` prop is the raw-SVG-primitives escape hatch; `filter` is also
 *  an SVG attribute, so the template refers to it under a clearer name. */
const customFilter = computed(() => props.filter);

// Blurred/offset OUTER shadows go through CSS `drop-shadow()` on the svg: the
// compositor runs those, while WebKit's CPU SVG rasterizer would otherwise
// re-blur the whole padded region every animated frame. Spread rings and inset
// layers stay in SVG — they are morphology/offset ops with no big blurs.
const svgShadows = computed(() => shadows.value.filter(s => s.inset || s.spread !== 0));
const cssShadowFilter = computed(() =>
  shadows.value
    .filter(s => !s.inset && s.spread === 0)
    .map(s => `drop-shadow(${s.x}px ${s.y}px ${s.blur}px ${s.color})`)
    .join(' ')
);
const shadowExtent = computed(() =>
  svgShadows.value.reduce(
    (m, s) => Math.max(m, Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.5 + Math.max(0, s.spread)),
    0
  )
);
const pad = computed(() => Math.ceil(props.blur * 3 + shadowExtent.value + props.filterPadding));

const rootStyle = computed(() => ({
  position: 'relative' as const,
  isolation: 'isolate' as const,
  ...((attrs.style as Record<string, string | number>) ?? {})
}));

const svgStyle = computed(() => ({
  position: 'absolute' as const,
  inset: 0,
  width: '100%',
  height: '100%',
  overflow: 'visible',
  pointerEvents: 'none' as const,
  zIndex: -1,
  filter: cssShadowFilter.value || undefined,
  // Promote the filtered layer: WebKit otherwise repaints the goo a frame or
  // two behind the plain-DOM content.
  willChange: 'filter, transform'
}));

let ro: ResizeObserver | null = null;

onMounted(() => {
  const el = groupEl.value;
  if (!el) return;
  const measure = () => {
    if (size.w === el.offsetWidth && size.h === el.offsetHeight) return;
    size.w = el.offsetWidth;
    size.h = el.offsetHeight;
  };
  measure();
  ro = new ResizeObserver(measure);
  ro.observe(el);
});

onBeforeUnmount(() => {
  ro?.disconnect();
  ro = null;
  engine.dispose();
});

const ctx: GooeyContextValue = {
  portal: portalEl,
  fill: props.fill,
  getGroup: () => groupEl.value,
  engine
};
provideGooey(ctx);

// `blur` feeds the engine's default blend range, so it has to follow the prop.
engine.gooBlur = props.blur;
watch(
  () => props.blur,
  blur => {
    engine.gooBlur = blur;
  }
);
</script>

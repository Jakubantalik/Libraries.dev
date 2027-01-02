<!--
  The goo filter chain, Vue edition: blur → alpha contrast → composite →
  optional noise displacement → shadow passes. Primitive-for-primitive the same
  as `filter.tsx`, including the shared `bin` pass and the merge order.
-->
<template>
  <feGaussianBlur in="SourceGraphic" :stdDeviation="blur" result="blur" />
  <feColorMatrix
    in="blur"
    type="matrix"
    :values="`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${intercept}`"
    result="goo"
  />
  <feComposite
    in="SourceGraphic"
    in2="goo"
    operator="atop"
    :result="wavy ? 'shape-raw' : 'shape'"
  />

  <!-- The liquid boundary itself undulates: the whole silhouette — edges, neck,
       shadow source — runs through one gentle displacement field. -->
  <template v-if="wavy">
    <feTurbulence
      type="fractalNoise"
      :baseFrequency="wavinessFreq"
      :numOctaves="2"
      seed="7"
      result="wave-noise"
    />
    <feDisplacementMap
      in="shape-raw"
      in2="wave-noise"
      :scale="waviness * 2"
      xChannelSelector="R"
      yChannelSelector="G"
      result="shape"
    />
  </template>

  <!-- Binarized silhouette, computed once and shared by every pass that needs
       it (each inset/spread pass used to re-run this identical matrix). -->
  <feColorMatrix
    v-if="shadows.some(s => s.inset || s.spread !== 0)"
    in="shape"
    type="matrix"
    :values="BINARIZE"
    result="bin"
  />

  <template v-for="(s, i) in shadows" :key="i">
    <InsetPass v-if="s.inset" :i="i" :s="s" />
    <ShadowPass v-else :i="i" :s="s" />
  </template>

  <feMerge v-if="shadows.length > 0">
    <!-- CSS paints the first shadow of the list on top: outer passes merge in
         reverse among themselves BELOW the shape; inset passes paint ABOVE. -->
    <feMergeNode v-for="i in outerDesc" :key="`o${i}`" :in="`s${i}`" />
    <feMergeNode in="shape" />
    <feMergeNode v-for="i in inner" :key="`i${i}`" :in="`s${i}`" />
  </feMerge>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ShadowLayer } from '../shadow';
import InsetPass from './InsetPass.vue';
import ShadowPass from './ShadowPass.vue';

const BINARIZE = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 60 -29.5';

const props = withDefaults(
  defineProps<{
    blur: number;
    contrast: number;
    shadows: ShadowLayer[];
    /** Max px the liquid boundary undulates. 0 (default) = calm geometric edge. */
    waviness?: number;
    /** Noise frequency of the undulation — lower = longer, lazier waves. */
    wavinessFreq?: number;
  }>(),
  { waviness: 0, wavinessFreq: 0.018 }
);

const wavy = computed(() => props.waviness > 0);
// Intercept tracks the slope so the alpha threshold stays near the same
// crossing as the classic 18/-7 goo pairing.
const intercept = computed(() => Math.round((0.5 - props.contrast * (5 / 12)) * 100) / 100);

const outerDesc = computed(() =>
  props.shadows
    .map((s, i) => (!s.inset ? i : -1))
    .filter(i => i >= 0)
    .reverse()
);
const inner = computed(() => props.shadows.map((s, i) => (s.inset ? i : -1)).filter(i => i >= 0));
</script>

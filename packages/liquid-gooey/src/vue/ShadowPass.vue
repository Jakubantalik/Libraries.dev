<!-- One outer shadow layer built from the merged liquid silhouette. -->
<template>
  <feMorphology
    v-if="s.spread !== 0"
    in="bin"
    :operator="s.spread > 0 ? 'dilate' : 'erode'"
    :radius="Math.abs(s.spread)"
    :result="`s${i}-sp`"
  />
  <feGaussianBlur
    v-if="s.blur > 0"
    :in="afterSpread"
    :stdDeviation="s.blur / 2"
    :result="`s${i}-b`"
  />
  <feOffset
    v-if="s.x !== 0 || s.y !== 0"
    :in="afterBlur"
    :dx="s.x"
    :dy="s.y"
    :result="`s${i}-o`"
  />
  <feFlood :floodColor="s.color" :result="`s${i}-c`" />
  <feComposite :in="`s${i}-c`" :in2="afterOffset" operator="in" :result="`s${i}`" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ShadowLayer } from '../shadow';

const props = defineProps<{ i: number; s: ShadowLayer }>();

const afterSpread = computed(() => (props.s.spread !== 0 ? `s${props.i}-sp` : 'shape'));
const afterBlur = computed(() => (props.s.blur > 0 ? `s${props.i}-b` : afterSpread.value));
const afterOffset = computed(() =>
  props.s.x !== 0 || props.s.y !== 0 ? `s${props.i}-o` : afterBlur.value
);
</script>

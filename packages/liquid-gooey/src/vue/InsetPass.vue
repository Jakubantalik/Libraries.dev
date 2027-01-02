<!-- CSS inset emulation on the LIQUID: paint the colour where the silhouette is
     NOT covered by a shrunk/offset/blurred copy of itself, clipped back to the
     silhouette — an inner ring, inner edge line or soft inner shadow that
     follows the merged goo through every state. -->
<template>
  <feMorphology
    v-if="s.spread !== 0"
    in="bin"
    :operator="s.spread > 0 ? 'erode' : 'dilate'"
    :radius="Math.abs(s.spread)"
    :result="`s${i}-er`"
  />
  <feOffset
    v-if="s.x !== 0 || s.y !== 0"
    :in="afterSpread"
    :dx="s.x"
    :dy="s.y"
    :result="`s${i}-o`"
  />
  <feGaussianBlur
    v-if="s.blur > 0"
    :in="afterOffset"
    :stdDeviation="s.blur / 2"
    :result="`s${i}-b`"
  />
  <!-- The band: silhouette minus its shrunk/offset self. -->
  <feComposite in="bin" :in2="afterBlur" operator="out" :result="`s${i}-band`" />
  <feFlood :floodColor="s.color" :result="`s${i}-c`" />
  <feComposite :in="`s${i}-c`" :in2="`s${i}-band`" operator="in" :result="`s${i}`" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ShadowLayer } from '../shadow';

const props = defineProps<{ i: number; s: ShadowLayer }>();

// Erode by the SPREAD only. An offset-only inset (`inset 0 1px 0 0`) must leave
// a 1px strip along the TOP edge and nothing else.
const afterSpread = computed(() => (props.s.spread !== 0 ? `s${props.i}-er` : 'bin'));
const afterOffset = computed(() =>
  props.s.x !== 0 || props.s.y !== 0 ? `s${props.i}-o` : afterSpread.value
);
const afterBlur = computed(() => (props.s.blur > 0 ? `s${props.i}-b` : afterOffset.value));
</script>

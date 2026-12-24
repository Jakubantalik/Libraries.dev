<template>
  <section class="w-full flex flex-col gap-1.5 mb-12" aria-label="Interactive playground">
    <h2 class="text-base font-normal leading-[34px] text-(--section-title-color)">Playground</h2>

    <div class="flex flex-col gap-4 bg-(--panel-bg) rounded-[10px] p-4">
      <div class="flex items-end gap-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-4">
        <div class="flex flex-col gap-[9px] min-w-0" role="radiogroup" aria-label="Orb state">
          <span class="text-xs font-normal leading-[14px] text-(--text-muted)">State</span>
          <div class="flex gap-2 items-center flex-wrap">
            <TabBtn
              v-for="s in STATES"
              :key="s"
              :active="state === s"
              @click="state = s"
            >{{ cap(s) }}</TabBtn>
          </div>
        </div>
      </div>

      <div class="flex items-end gap-6 max-sm:flex-col max-sm:items-stretch max-sm:gap-4">
        <div class="flex flex-col gap-[9px] min-w-0" role="radiogroup" aria-label="Orb size">
          <span class="text-xs font-normal leading-[14px] text-(--text-muted)">Size</span>
          <div class="flex gap-2 items-center">
            <TabBtn
              v-for="s in SIZES"
              :key="s"
              :active="size === s"
              @click="size = s"
            >{{ s }}px</TabBtn>
          </div>
        </div>

        <div class="flex flex-col gap-[9px] min-w-[100px] w-[140px] max-sm:w-full">
          <span class="text-xs font-normal leading-[14px] text-(--text-muted)">Speed</span>
          <div class="strength-track relative w-full h-9 rounded-lg bg-(--strength-bg) shadow-(--strength-shadow) overflow-hidden cursor-grab active:cursor-grabbing hover:bg-(--strength-hover)">
            <div
              class="absolute top-0 left-0 bottom-0 rounded-lg bg-(--strength-fill-bg) shadow-(--strength-shadow) transition-[width] duration-[80ms] ease-out pointer-events-none"
              :style="{ width: `${fillPct}%` }"
            />
            <span class="absolute top-0 left-[11px] h-full flex items-center text-[11px] font-normal leading-[14px] text-(--text-muted) whitespace-nowrap pointer-events-none z-[1]">{{ (speed / 100).toFixed(2) }}×</span>
            <input
              class="strength-input appearance-none absolute inset-0 w-full h-full m-0 p-0 bg-transparent cursor-grab opacity-0 z-[2] active:cursor-grabbing"
              type="range"
              :min="SPEED_MIN"
              :max="SPEED_MAX"
              :step="5"
              :value="speed"
              aria-label="Animation speed"
              @input="onSpeedInput"
            />
          </div>
        </div>
      </div>
    </div>

    <div class="relative w-full min-h-[304px] rounded-[10px] bg-(--surface) flex flex-col items-center justify-center p-12 gap-6 max-sm:p-6">
      <ThinkingOrb
        :key="`${state}-${size}`"
        :state="state"
        :size="size"
        :speed="speed / 100"
        :paused="paused"
      />
      <PlayPauseToggle
        :playing="!paused"
        class="max-sm:absolute max-sm:bottom-6 max-sm:left-1/2 max-sm:-translate-x-1/2"
        :on-toggle="togglePaused"
      />
    </div>

    <div class="flex items-start h-auto bg-(--code-bg) rounded-[10px] py-1.5 pr-10 pl-3 overflow-hidden relative max-sm:hidden">
      <code class="font-[Roboto_Mono,monospace] text-sm leading-[22px] text-(--code-text) whitespace-pre overflow-x-auto min-w-0 flex-1">{{ snippet }}</code>
      <CopyButton :get-text="() => snippet" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { OrbSize, OrbState } from 'thinking-orbs/vue';
import { ThinkingOrb } from 'thinking-orbs/vue';
import TabBtn from './TabBtn.vue';
import CopyButton from './CopyButton.vue';
import PlayPauseToggle from './PlayPauseToggle.vue';
import { buildVueSnippet } from '../lib/snippets';

const props = defineProps<{
  /** Speed as percent (25..300), lifted to App so it also drives the hero examples. */
  speed: number;
  onSpeedChange: (value: number) => void;
}>();

const STATES: OrbState[] = [
  'working',
  'searching',
  'solving',
  'listening',
  'connecting',
  'weaving',
  'composing',
  'breathing',
  'shaping'
];
const SIZES: OrbSize[] = [64, 32, 20];

const SPEED_MIN = 25;
const SPEED_MAX = 300;

const state = ref<OrbState>('listening');
const size = ref<OrbSize>(64);
// Playground starts paused so the page loads quietly; the PlayPauseToggle
// below only flips this local state, so the surrounding Examples keep
// auto-playing regardless.
const paused = ref(true);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function togglePaused() {
  paused.value = !paused.value;
}

function onSpeedInput(event: Event) {
  props.onSpeedChange(Number((event.target as HTMLInputElement).value));
}

const snippet = computed(() => buildVueSnippet(state.value, size.value, props.speed));
const fillPct = computed(() => ((props.speed - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100);
</script>

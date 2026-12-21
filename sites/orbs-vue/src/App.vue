<template>
  <main class="flex flex-col items-center max-w-[883px] mx-auto w-full px-6 pb-16 max-sm:px-4 max-sm:pb-12">
    <Header
      :debug="debug"
      :on-toggle-debug="toggleDebug"
      :big-chips="bigChips"
      :on-toggle-big-chips="toggleBigChips"
      :small-all="smallAll"
      :on-toggle-small-all="toggleSmallAll"
    />

    <Examples :speed="speed / 100" :debug="debug" :big-chips="bigChips" :small-all="smallAll" />

    <section class="w-full mb-6" aria-label="Installation">
      <div class="flex items-center justify-between gap-3 mb-1 flex-wrap">
        <h2 class="text-base font-normal leading-[34px] text-(--section-title-color)">Installation</h2>
        <div class="flex gap-1" role="radiogroup" aria-label="Platform">
          <TabBtn
            v-for="opt in PLATFORM_OPTIONS"
            :key="opt.value"
            :active="platform === opt.value"
            role="radio"
            :aria-checked="platform === opt.value"
            @click="platform = opt.value"
          >{{ opt.label }}</TabBtn>
        </div>
      </div>
      <div class="flex items-center h-10 bg-(--code-bg) rounded-[10px] py-0.5 pr-10 pl-3 overflow-hidden relative">
        <code class="font-[Roboto_Mono,monospace] text-sm leading-[22px] text-(--code-text) whitespace-pre overflow-x-auto min-w-0 flex-1">{{ installCmd }}</code>
        <CopyButton :get-text="() => installCmd" />
      </div>
      <p v-if="installNote" class="mt-2 text-[13px] leading-[20px] text-(--section-title-muted)">
        {{ installNote.text }}
        <template v-if="installNote.href">
          {' '}
          <a
            class="underline underline-offset-2 hover:text-(--section-title-color)"
            :href="installNote.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ installNote.hrefLabel ?? 'View on GitHub' }}</a>
        </template>
      </p>
    </section>

    <section class="w-full mb-6" aria-label="Usage">
      <h2 class="text-base font-normal leading-[34px] text-(--section-title-muted) mb-1">Usage</h2>
      <div class="flex items-start h-auto bg-(--code-bg) rounded-[10px] py-1.5 pr-10 pl-3 overflow-hidden relative">
        <code class="font-[Roboto_Mono,monospace] text-sm leading-[22px] text-(--code-text) whitespace-pre overflow-x-auto min-w-0 flex-1">{{ usageCode }}</code>
        <CopyButton :get-text="() => usageCode" />
      </div>
    </section>

    <Playground :speed="speed" :on-speed-change="setSpeed" />

    <Footer />
  </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import Header from './components/Header.vue';
import Examples from './components/Examples.vue';
import Playground from './components/Playground.vue';
import Footer from './components/Footer.vue';
import CopyButton from './components/CopyButton.vue';
import TabBtn from './components/TabBtn.vue';
import { useTheme } from './hooks/useTheme';
import {
  INSTALL_BY_PLATFORM,
  INSTALL_NOTE_BY_PLATFORM,
  PLATFORM_OPTIONS,
  USAGE_BY_PLATFORM,
  type Platform,
} from './lib/platforms';

// Drives `data-theme` on <html>, which is the signal the orb's `auto` theme
// detection reads — the orbs follow the site theme through the library's real
// ancestor walk rather than through a prop.
useTheme();

// Speed lives on App so the Playground slider drives both the playground
// preview AND the hero examples above. Stored as 25..300 percent to match
// the slider range; consumers convert to a multiplier via `speed / 100`.
const speed = ref(100);
// Dev-only: strip the gray hero surfaces to inspect the orbs in isolation.
const debug = ref(false);
// Dev-only: render the small chips as large pills.
const bigChips = ref(false);
// Dev-only: force every pill (hero + chips) to the small chip style.
const smallAll = ref(false);
const platform = ref<Platform>('vue');

const installCmd = computed(() => INSTALL_BY_PLATFORM[platform.value]);
const usageCode = computed(() => USAGE_BY_PLATFORM[platform.value]);
const installNote = computed(() => INSTALL_NOTE_BY_PLATFORM[platform.value]);

const toggleDebug = () => (debug.value = !debug.value);
const toggleBigChips = () => (bigChips.value = !bigChips.value);
const toggleSmallAll = () => (smallAll.value = !smallAll.value);
const setSpeed = (value: number) => (speed.value = value);
</script>

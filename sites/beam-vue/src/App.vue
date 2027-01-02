<template>
  <main class="page">
    <header class="head">
      <div>
        <h1>Border beam <span class="tag">Vue</span></h1>
        <p class="sub">
          Five presets drawn by the same stylesheet generator, pulse driver and
          dither engine as the React build.
        </p>
      </div>

      <div class="controls">
        <div class="group" role="radiogroup" aria-label="Look">
          <button
            v-for="opt in LOOKS"
            :key="opt"
            type="button"
            class="chip"
            role="radio"
            :aria-checked="look === opt"
            :class="{ on: look === opt }"
            @click="look = opt"
          >{{ opt }}</button>
        </div>

        <div class="group" role="radiogroup" aria-label="Theme">
          <button
            v-for="opt in THEMES"
            :key="opt"
            type="button"
            class="chip"
            role="radio"
            :aria-checked="theme === opt"
            :class="{ on: theme === opt }"
            @click="setTheme(opt)"
          >{{ opt }}</button>
        </div>

        <div class="group">
          <button type="button" class="chip" :class="{ on: active }" @click="active = !active">
            {{ active ? 'running' : 'paused' }}
          </button>
        </div>
      </div>
    </header>

    <section class="band">
      <h2>Rotate family</h2>
      <div class="grid grid-3">
        <BorderBeam size="sm" :look="look" :theme="theme" :active="active">
          <button class="btn sm" type="button">Subscribe</button>
        </BorderBeam>

        <BorderBeam size="md" :look="look" :theme="theme" :active="active">
          <div class="card md">
            <span class="dot" />
            <div>
              <strong>Generating a response</strong>
              <span>four files changed</span>
            </div>
          </div>
        </BorderBeam>

        <BorderBeam size="line" :look="look" :theme="theme" :active="active">
          <div class="card line">
            <span>Recording…</span>
            <span class="mono">0:14</span>
          </div>
        </BorderBeam>
      </div>
    </section>

    <section class="band">
      <h2>Pulse family</h2>
      <div class="grid grid-2">
        <BorderBeam size="pulse-outside" :look="look" :theme="theme" :active="active">
          <div class="card pulse">
            <strong>Deploying</strong>
            <span>halo blooms outward, uncropped</span>
          </div>
        </BorderBeam>

        <BorderBeam size="pulse-inner" :look="look" :theme="theme" :active="active">
          <div class="card pulse">
            <strong>Listening</strong>
            <span>glow breathes inside the border</span>
          </div>
        </BorderBeam>
      </div>
    </section>

    <section class="band">
      <h2>Colour</h2>
      <div class="grid grid-4">
        <BorderBeam
          v-for="variant in VARIANTS"
          :key="variant"
          size="sm"
          :color-variant="variant"
          :look="look"
          :theme="theme"
          :active="active"
        >
          <button class="btn sm" type="button">{{ variant }}</button>
        </BorderBeam>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { BorderBeam } from 'border-beam/vue';
import type { BorderBeamColorVariant, BorderBeamLook, BorderBeamTheme } from 'border-beam/vue';

const LOOKS: BorderBeamLook[] = ['glow', 'dither'];
const THEMES: Array<'dark' | 'light'> = ['dark', 'light'];
const VARIANTS: BorderBeamColorVariant[] = ['colorful', 'ocean', 'sunset', 'gold'];

const look = ref<BorderBeamLook>('glow');
const theme = ref<'dark' | 'light'>('dark');
const active = ref(true);

// The page substrate follows the beam's own theme knob, so the dark/light
// switch reads end to end instead of only on the beam.
function setTheme(next: 'dark' | 'light') {
  theme.value = next;
  document.documentElement.dataset.theme = next;
}

onMounted(() => {
  document.documentElement.dataset.theme = theme.value;
});
watch(theme, t => {
  document.documentElement.dataset.theme = t;
});

// Keeps the type import referenced in the template's editor experience.
const _themeType: BorderBeamTheme = theme.value;
</script>

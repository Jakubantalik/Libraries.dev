<template>
  <main class="page">
    <header class="head">
      <div>
        <h1>Metal FX <span class="tag">Vue</span></h1>
        <p class="sub">
          One shared WebGL renderer drives every instance. Same shader, glow,
          rim and reflection engines as the React build.
        </p>
      </div>

      <div class="controls">
        <div class="group" role="radiogroup" aria-label="Preset">
          <button
            v-for="p in PRESETS"
            :key="p"
            type="button"
            class="chip"
            role="radio"
            :aria-checked="preset === p"
            :class="{ on: preset === p }"
            @click="preset = p"
          >{{ p }}</button>
        </div>

        <div class="group" role="radiogroup" aria-label="Theme">
          <button
            v-for="t in THEMES"
            :key="t"
            type="button"
            class="chip"
            role="radio"
            :aria-checked="theme === t"
            :class="{ on: theme === t }"
            @click="setTheme(t)"
          >{{ t }}</button>
        </div>

        <div class="group">
          <button type="button" class="chip" :class="{ on: !paused }" @click="paused = !paused">
            {{ paused ? 'paused' : 'running' }}
          </button>
        </div>
      </div>
    </header>

    <section class="band">
      <h2>Rings</h2>
      <div class="stage">
        <MetalFx preset="chromatic" :theme="theme" :paused="paused" variant="button" :strength="strength" :glow-gain="1">
          <button class="fx-btn" type="button">Upgrade to Pro</button>
        </MetalFx>

        <MetalFx preset="silver" :theme="theme" :paused="paused" variant="button" :strength="strength">
          <button class="fx-btn" type="button">Send</button>
        </MetalFx>

        <MetalFx preset="gold" :theme="theme" :paused="paused" variant="circle" :strength="strength">
          <button class="fx-icon" type="button" aria-label="Add">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
          </button>
        </MetalFx>
      </div>
    </section>

    <section class="band">
      <h2>Text and badge</h2>
      <div class="stage stage-tall">
        <MetalText
          :font="'500 34px/1.1 Inter, sans-serif'"
          color="#8f8f8f"
          :theme="theme"
          :strength="strength"
        >Metal</MetalText>

        <MetalBadge :theme="theme" :strength="strength" :scale="1.6" />
      </div>
    </section>

    <section class="band">
      <h2>Strength</h2>
      <div class="stage">
        <div class="row">
          <input
            class="range"
            type="range"
            min="0"
            max="100"
            :value="Math.round(strength * 100)"
            aria-label="Effect strength"
            @input="onStrength"
          />
          <span class="mono">{{ strength.toFixed(2) }}</span>
        </div>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { MetalFx, MetalText, MetalBadge } from 'metal-fx/vue';
import type { MetalFxPreset } from 'metal-fx/vue';

const PRESETS: MetalFxPreset[] = ['chromatic', 'silver', 'gold'];
const THEMES: Array<'dark' | 'light'> = ['dark', 'light'];

const preset = ref<MetalFxPreset>('chromatic');
const theme = ref<'dark' | 'light'>('dark');
const strength = ref(1);
const paused = ref(false);

function setTheme(next: 'dark' | 'light') {
  theme.value = next;
  document.documentElement.dataset.theme = next;
}

function onStrength(event: Event) {
  strength.value = Number((event.target as HTMLInputElement).value) / 100;
}

onMounted(() => {
  document.documentElement.dataset.theme = theme.value;
});
</script>

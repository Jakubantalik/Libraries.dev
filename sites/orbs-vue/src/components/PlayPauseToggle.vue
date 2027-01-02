<template>
  <button
    :class="[
      'playground-play-toggle z-[2] inline-grid place-items-center size-8 border-0 rounded-full bg-(--toggle-bg) text-(--toggle-color) cursor-pointer transition-[background-color,color] duration-200 [-webkit-tap-highlight-color:transparent] hover:bg-(--toggle-hover) hover:text-(--toggle-hover-color) focus-visible:outline-2 focus-visible:outline-[rgba(255,255,255,0.5)] focus-visible:outline-offset-2 [&_.t-icon_svg]:size-3.5 [&_.t-icon_svg]:fill-current [&_.t-icon_svg]:stroke-none',
      className,
    ]"
    type="button"
    :data-state="playing ? 'b' : 'a'"
    :aria-pressed="playing"
    :aria-label="playing ? 'Pause shader animation' : 'Play shader animation'"
    @click="onToggle"
  >
    <span class="t-icon" data-icon="a">
      <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M4.5 2.5v11l9-5.5z" /></svg>
    </span>
    <span class="t-icon" data-icon="b">
      <svg aria-hidden="true" viewBox="0 0 16 16">
        <rect x="4" y="3" width="3" height="10" rx="1" />
        <rect x="9" y="3" width="3" height="10" rx="1" />
      </svg>
    </span>
  </button>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ playing: boolean; onToggle: () => void; className?: string }>(), {
  className: '',
});
</script>

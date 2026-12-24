<template>
  <button
    class="copy-btn absolute top-0.5 right-0.5 shrink-0 inline-grid place-items-center size-9 border-none rounded-[10px] bg-transparent cursor-pointer p-0 text-inherit transition-[background-color] duration-150 hover:bg-(--copy-hover) focus-visible:outline-2 focus-visible:outline-[rgba(255,255,255,0.5)] focus-visible:outline-offset-[-2px] focus-visible:rounded-lg [&_svg]:size-4"
    type="button"
    :data-state="state"
    aria-label="Copy"
    @click="handleClick"
  >
    <span class="t-icon" data-icon="a">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    </span>
    <span class="t-icon" data-icon="b">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  </button>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

const props = defineProps<{ getText: () => string }>();

const state = ref<'a' | 'b'>('a');
let timer: ReturnType<typeof setTimeout> | undefined;

function copyToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

function handleClick() {
  copyToClipboard(props.getText());
  state.value = 'b';
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => (state.value = 'a'), 2000);
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

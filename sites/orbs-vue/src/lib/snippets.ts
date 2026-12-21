/**
 * The Playground's code snippet.
 *
 * Lives in a plain .ts module on purpose: an SFC's blocks are delimited by
 * `<template>` / `</script>` markers, so a snippet that spells those tags out
 * inside a `<script setup>` block terminates it early and the rest of the file
 * gets parsed as template markup.
 */

import type { OrbSize, OrbState } from 'thinking-orbs/vue';

export function buildVueSnippet(state: OrbState, size: OrbSize, speed: number): string {
  const attrs = [`state="${state}"`, `:size="${size}"`];
  if (speed !== 100) attrs.push(`:speed="${(speed / 100).toFixed(2)}"`);
  return `<script setup lang="ts">
import { ThinkingOrb } from 'thinking-orbs/vue';
</script>

<template>
  <ThinkingOrb ${attrs.join(' ')} />
</template>`;
}

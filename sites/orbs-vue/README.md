# Thinking orbs — Vue

The Vue port of the thinking-orbs showpiece. Same nine states, same tunings,
same painter: the component is a thin binding over the framework-free engine in
`packages/thinking-orbs/src/engine`, so a frame here and a frame in the React
build are the same list of dots.

## What this covers

- `packages/thinking-orbs/src/vue/` — the Vue component
  - `ThinkingOrb.vue` — rAF loop, shared `performance.now` clock, DPR cap 2,
    offscreen + hidden-tab pause, reduced-motion static frame, `role="img"`
    label, optional pointer gravity
  - `theme.ts` — `useResolvedDark` / `useReducedMotion` composables, the same
    three-layer theme resolution as the React hooks (prop → ancestor
    `data-theme`/`.dark`/`.light` → `prefers-color-scheme`)
  - `types.ts` — `ThinkingOrbProps`, prop-for-prop identical to the React one
- `sites/orbs-vue/` — this site: Examples, Playground, Installation and Usage
  sections, ported from the React site

## Run it

```bash
npm install          # from the repo root
npm run dev:site-orbs-vue     # http://localhost:5178
npm run build:site-orbs-vue
npm run typecheck -w @sites/orbs-vue
```

## Using the component

```vue
<script setup lang="ts">
import { ThinkingOrb } from 'thinking-orbs/vue';
</script>

<template>
  <ThinkingOrb state="listening" :size="64" />
</template>
```

Props: `state`, `size`, `theme`, `speed`, `paused`, `color`, `dots`, `dotSize`,
`opts`, `frame`, `gravity` — same names, defaults and meanings as the React
component. Unlisted attributes and `class`/`style` fall through to the canvas.

## Not done yet

- `thinking-orbs/vue` is resolved by source alias inside this repo, like the
  React site resolves `thinking-orbs`. Publishing it as a real subpath export
  (build entry + `.d.ts` for the SFC) is the next step.
- `sites/orbs-vue` is a parallel page, not a replacement: `sites/orbs` still
  builds and ships. Folding the two into one site is a later decision.

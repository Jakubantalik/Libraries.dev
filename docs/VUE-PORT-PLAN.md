# Vue migration plan — border-beam & liquid-gooey

Status: **first slice landed.** Both libraries now have a Vue entry that shares
their framework-free internals with the React build; the React entries are
unchanged and still build.

The pattern is the one thinking-orbs already proved: keep the math, the
stylesheet generator and the animation engines framework-agnostic, and write the
binding twice. There is no second implementation of any effect.

---

## 1. Border beam (`packages/border-beam`)

### What is shared, unchanged

| Module | Role | Lines |
|---|---|---|
| `src/styles.ts` | generates the per-instance CSS (layers, keyframes, tokens) | 2543 |
| `src/pulseDriver.ts` | shared fps-capped rAF driver for the pulse presets | 108 |
| `src/dither/engine.ts` | canvas dither renderer | 1669 |
| `src/dither/presets.ts` | per-size dither tunings | 116 |
| `src/dither/index.ts` | dither controller + mood easing | 171 |

None of these import React, so the Vue component calls them directly.

### What was written

- `src/vue/BorderBeam.vue` — the binding: id generation, system-theme
  subscription, radius auto-detection, offscreen pause, pulse/fade state
  machine, dither lazy-load + mood easing, stylesheet injection.
- `src/vue/types.ts` — `BorderBeamProps` without the React-only members.
- `src/vue/index.ts` — the `border-beam/vue` surface (component, props types,
  presets, dither presets).
- `sites/beam-vue/` — demo: five presets, glow/dither, dark/light, colour
  variants.

### Deliberate differences

- The generated stylesheet is injected into `document.head` instead of being
  rendered as a sibling `<style>` node. Same selectors (`[data-beam="{id}"]`),
  same lifetime (removed on unmount).
- The wrapper is a single-root component, so attrs fall through explicitly
  (`inheritAttrs: false` + class/style merge) rather than by React's spread.

### Not done

- The `border-beam/vue` subpath is resolved by source alias, not published: no
  build entry and no `.d.ts` for the SFC yet.
- `dts` output for `src/vue` is excluded from the package build so the published
  tarball does not ship a declaration that points at an untyped `.vue`.

---

## 2. Liquid gooey (`packages/liquid-gooey`)

This one is a bigger binding: the React layer is ~1,700 lines of context,
measurement, portals and SVG structure. The shared part is the engine.

### What is shared, unchanged

| Module | Role | Lines |
|---|---|---|
| `src/observer.ts` | `ObserveEngine` — measurement, springs, merge, melt | 2223 |
| `src/geometry.ts` | offset/radius maths, rounded-rect path | 66 |
| `src/spring.ts` | spring presets, easing compilation, `resolveTransition` | 166 |
| `src/shadow.ts` | `box-shadow` parser → SVG filter layers | 53 |

### What was written

- `src/vue/Gooey.vue` — the group: SVG filter chain, CSS `drop-shadow` split for
  the blurred outer shadows, resize measurement, engine lifecycle, provide.
- `src/vue/FilterPrimitives.vue`, `InsetPass.vue`, `ShadowPass.vue` — the filter
  chain ported primitive-for-primitive, including the shared `bin` pass and the
  merge order.
- `src/vue/GooeyItem.vue` — both item modes: mirrored (one JS clock drives the
  wrapper and its blob) and observed (registers with the engine for
  `evolve`/`move`).
- `src/vue/LiquidItem.vue` — the public API and the same knob→physics mapping
  (`zeta`, `mapMorphSprings`, `mapMove`, `mapBend`).
- `src/vue/context.ts`, `hooks.ts`, `types.ts`, `index.ts`.
- `sites/gooey-vue/` — demo: merge (draggable droplets), move (tab indicator),
  shape (jelly resize).

### Portal approach

React wraps each blob in `createPortal(blob, ctx.portal)`. Vue has no direct
equivalent, so the blob sits in a `<Teleport :to="portal">`, gated on the portal
`<g>` ref existing. The blob still lives inside the filtered `<g>`, which is the
only thing that matters to the filter.

### Deferred (explicitly out of this slice)

- `effect="melt"` — the image-melt layer (456 lines + `<pattern>`/`<mask>`
  overlay svg). Falls back to `"morph"` with a dev warning.
- `contactBlur` / `dissolve` — the melt structure the engine writes into.
  `LiquidItem` does not map these yet.
- `sites/gooey-vue` is a focused demo, not a port of the 4,500-line React
  playground.

---

## 3. Metal FX (`packages/metal-fx`)

Same split: one shared WebGL renderer, one glow/rim/reflection/cursor-light
stack, and a binding per framework.

### What is shared, unchanged

| Module | Role |
|---|---|
| `src/engine/renderer/*` | shared GL canvas, per-instance 2D composite, loop |
| `src/engine/glow/*`, `rim.ts` | halo/catch-light SVG, inner rim pass |
| `src/engine/reflection/*`, `cursor/light.ts` | proximity reflections, cursor glint |
| `src/engine/presets.ts`, `shaders.ts`, `textMask.ts` | material presets, shader source, glyph mask |
| `src/styles.ts` | the injected component stylesheet |

None of these import React.

### What was written

- `src/vue/MetalFx.vue` — the binding: instance lifecycle, glow/rim rebuild on
  resize and DPR change, offscreen pause, reflection wiring, theme resolution.
- `src/vue/MetalText.vue` — glyph mask, bare-root styling, computed inner-shadow
  overlay (glyph alpha minus itself shifted down).
- `src/vue/MetalBadge.vue` — the design's layered pill.
- `src/vue/useMetalBend.ts` — cursor "liquid dent", both the vector ring path and
  the SVG displacement path.
- `src/vue/useMetalTextReflection.ts` — confines a reflection to letterforms.
- `src/vue/glowBridge.ts` — the module-scope loop ↔ glow callback; it must be
  installed once, before any instance mounts.
- `src/vue/defaults.ts`, `types.ts`, `useResolvedTheme.ts`, `index.ts`.
- `sites/metal-vue/` — demo: rings (three presets × button/circle), metal text,
  badge, strength and theme.

### Deliberate differences

- `defineExpose({ root, canvas, content })` replaces `forwardRef` +
  `useImperativeHandle`, so the composables take a getter for the root element
  instead of a `RefObject`.
- The stylesheet and the glow bridge are installed from a module-scope
  `<script>` block in `MetalFx.vue`, the Vue equivalent of the React module's
  top-level side effects.

### Not done

- `reflectionTargets` accepts Vue refs; React's raw `RefObject` shape is not
  accepted (there is no `.current` in Vue).
- The demo is focused, not a port of the React demo's panels.

---

## 4. Verification

```bash
npm run typecheck -w thinking-orbs -w @sites/orbs-vue
npm run typecheck -w border-beam -w @sites/beam-vue
npm run typecheck -w liquid-gooey -w @sites/gooey-vue
npm run typecheck -w metal-fx -w @sites/metal-vue
npm run build:orbs            # React libraries still build
npm run build:metal
npm run build -w @sites/beam-vue
npm run build -w @sites/gooey-vue
npm run build -w @sites/metal-vue
```

React side is untouched by construction: no React file was edited, and every
library's `typecheck` + `build` was re-run after adding `src/vue`.

---

## 5. Next steps (in order)

1. **Packaging** — add `./vue` export maps + build entries for all four
   packages, and a real `.d.ts` story for SFCs (hand-written component
   declarations or `vue-tsc` based declaration emit).
2. **liquid-gooey melt** — port `imageMelt` (registry, `<pattern>`, the
   mask-clipped overlay svg) and wire `contactBlur`/`dissolve` through.
3. **Remaining libraries** — the same pattern applies to `bot-avatars`,
   `img-fx`, `voice-glow`, `voice-ring`, `distortion-waves`; `voice-ring` /
   `voice-glow` have no pure core yet, so they need a split first.
4. **Site consolidation** — decide whether `sites/*-vue` stay parallel demos or
   become the only site per library.

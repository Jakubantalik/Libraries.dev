// The Vue entry for metal-fx:
//
//   <MetalFx preset="chromatic" :strength="0.8">…</MetalFx>
//
// Same shared WebGL renderer, glow, rim, reflection and cursor-light engines as
// the React build; this entry is only the binding.

export { default as MetalFx } from './MetalFx.vue';
export { default as MetalText } from './MetalText.vue';
export { default as MetalBadge } from './MetalBadge.vue';

export { useMetalBend } from './useMetalBend';
export { useMetalTextReflection } from './useMetalTextReflection';

export type { MetalFxProps, MetalFxExposed, MetalFxVariant, MetalFxTheme, MetalFxPreset, MetalFxReflectionTarget } from './types';
export type { TextInnerShadow } from './textInnerShadow';

// Power-user surface: the engine primitives, so a Vue consumer can drive the
// same renderer directly.
export { BEND, BEND_DEFAULTS, setBendConfig, resetBendConfig, type BendConfig } from '../engine/bend/config';
export { paintTextRun, textMaskDataUrl } from '../engine/textMask';
export {
  PRESETS,
  SHAPE_NONE,
  SHAPE_CIRCLE,
  SHAPE_DAISY,
  SHAPE_DIAMOND,
  SHAPE_METABALLS,
  FIT_NONE,
  FIT_CONTAIN,
  FIT_COVER,
  hexToRgb,
  hexToRgba,
  type Preset,
  type PresetMode,
  type PresetName,
  type PresetTheme,
} from '../engine/presets';
export {
  createInstance,
  destroyInstance,
  updateInstance,
  setSharedPreset,
  setSharedPresetMode,
  getSharedPreset,
  setInstanceDeform,
  redrawInstance,
  pauseShared,
  resumeShared,
} from '../engine/renderer/loop';
export type { MetalFxInstance, DeformFn, DeformLayers, MaskFn } from '../engine/renderer/core';
export { RIM_DEFAULTS, type RimOptions } from '../engine/rim';
export { isMetalFxSupported } from '../engine/renderer/core';
export {
  GLOW,
  GLOW_DEFAULTS,
  GLOW_MARKUP_KEYS,
  setGlowConfig,
  resetGlowConfig,
  subscribeGlowConfig,
  type GlowConfig,
} from '../engine/glow/config';
export {
  CURSOR_LIGHT,
  CURSOR_LIGHT_DEFAULTS,
  setCursorLightConfig,
  resetCursorLightConfig,
  setCursorSprite,
  type CursorLightConfig,
  type CursorSprite,
} from '../engine/cursor/light';
export {
  REFLECTION_OCCLUDER,
  REFLECTION_OCCLUDER_DEFAULTS,
  setReflectionOccluderConfig,
  resetReflectionOccluderConfig,
  type ReflectionOccluderConfig,
} from '../engine/reflection/paint';

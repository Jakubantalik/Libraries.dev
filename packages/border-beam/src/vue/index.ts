// The Vue entry for border-beam: `import { BorderBeam } from 'border-beam/vue'`.
//
// Same stylesheet generator, same pulse driver, same dither engine as the React
// component — this entry only re-expresses the binding.

export { default as BorderBeam } from './BorderBeam.vue';
export type { BorderBeamProps } from './types';

export type {
  BorderBeamSize,
  BorderBeamTheme,
  BorderBeamColorVariant,
  BorderBeamLook,
  BorderBeamMood,
  BorderBeamSuccess,
  BorderBeamSuccessController,
  SizeConfig,
  ThemeColors,
} from '../types';

export { sizePresets, sizeThemePresets, themeColors } from '../styles';
export { DITHER_PRESETS as ditherPresets } from '../dither/presets';
export type { DitherPreset, DitherMood, DitherOptions } from '../dither/presets';

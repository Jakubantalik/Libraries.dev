// The Vue entry point: `import { ThinkingOrb } from 'thinking-orbs/vue'`.
//
// A thin binding over the same framework-free engine the React component
// uses, so both builds paint identical frames for the same (state, size, t).
// Props are prop-for-prop identical; only the declaration form differs.

export { default as ThinkingOrb } from './ThinkingOrb.vue';

export type { ThinkingOrbProps } from './types';
export { useResolvedDark, useReducedMotion } from './theme';

// Re-exported so a Vue consumer never has to reach into the React entry for
// the types the props refer to.
export type { OrbState, OrbSize, OrbTheme } from '../types';
export type { ModeOpts } from '../engine/profiles';
export type { ModeFrame, Dot, Line, OrbFrame } from '../engine/types';
export type { GravityOptions, CursorSprite } from '../gravity';

import type { TextInnerShadow } from './textInnerShadow';

/** White core under a badge label: solid radius (% of ellipse), ramp width,
 *  opacity, ellipse size (% of box). */
export interface MetalBadgeCore {
  r: number;
  blur: number;
  a: number;
  size: number;
}

/** Tuned on the demo's "Plan Pro" card. */
export const METAL_TEXT_DEFAULTS = Object.freeze({
  metalOpacity: 0.62,
  shaderScale: 2.8,
  glowGain: 2.5,
  innerShadow: { offsetY: 1, blur: 0.5, alpha: 0.9 } as TextInnerShadow,
});

/** Tuned on the demo's "Live mode · New" card. */
export const METAL_BADGE_DEFAULTS = Object.freeze({
  metalOpacity: 0.8,
  shaderScale: 1.6,
  core: Object.freeze({ r: 46, blur: 100, a: 0.94, size: 49 }) as MetalBadgeCore,
  gradient: 0,
  glow: 0.41,
});

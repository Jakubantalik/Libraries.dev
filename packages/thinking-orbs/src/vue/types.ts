import type { ModeOpts } from '../engine/profiles';
import type { ModeFrame } from '../engine/types';
import type { GravityOptions } from '../gravity';
import type { OrbSize, OrbState, OrbTheme } from '../types';

/**
 * Props for the `ThinkingOrb` Vue component.
 *
 * Mirrors the React surface prop-for-prop — same names, same defaults, same
 * meanings — so a codebase moving from React to Vue changes the template, not
 * the knobs. The nine states and the tuning behind them are shared with the
 * React build through the framework-free engine.
 */
export interface ThinkingOrbProps {
  /** Which animation to show. @default 'working' */
  state?: OrbState;

  /** Tuned size preset — 64, 32 or 20 CSS px. @default 64 */
  size?: OrbSize;

  /** Theme mode; `auto` detects from the host project. @default 'auto' */
  theme?: OrbTheme;

  /** Animation speed multiplier on top of the preset's baked speed. @default 1 */
  speed?: number;

  /** Freeze the animation on the current frame. @default false */
  paused?: boolean;

  /**
   * Optional ink tint — any `#rgb`, `#rrggbb` or `rgb()` color. The orb's
   * depth-shading ramp is preserved on the tint, so colored orbs read with the
   * same 3D language as the grayscale default.
   */
  color?: string;

  /**
   * Density multiplier for the mode's dot/strand/node counts, applied with the
   * same paired-count scaler the size presets use so the mode keeps its
   * balance. Clamped to a 0.1 floor. @default 1
   */
  dots?: number;

  /**
   * Radius multiplier for every dot, applied with the same scaler the size
   * presets use so near/far falloff keeps its proportion. @default 1
   */
  dotSize?: number;

  /**
   * Advanced: raw draw options merged over the resolved preset, last. Unknown
   * keys are ignored; a key the current state does not read does nothing.
   */
  opts?: ModeOpts;

  /**
   * Escape hatch below `opts`: replace the state's geometry outright. The
   * function gets `(size, t, opts)` and returns the frame to paint. The
   * painter, theme, tint, pause and offscreen handling all stay the library's.
   */
  frame?: ModeFrame;

  /**
   * Gravity: the orb pulls at the pointer. Needs the platform's real pointer
   * raster (`gravity.sprite`, or `setGravitySprite`) or it stays off; off
   * automatically under reduced motion, forced colours, coarse pointers and
   * zoom. `true` takes the defaults. See gravity.ts.
   */
  gravity?: boolean | GravityOptions;
}

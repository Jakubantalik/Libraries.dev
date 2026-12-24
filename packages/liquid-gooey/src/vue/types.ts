import type { EvolveOptions, MoveOptions } from '../observer';

/** Liquid behavior of a piece. Anything past 'morph' runs on the measurement
 *  engine, so it implies observe mode. */
export type GooeyEffect = 'morph' | 'evolve' | 'move';

/** The two public liquid behaviors plus the two content behaviors:
 *  - 'morph' (default): pieces merge gooily, change shape like jelly.
 *  - 'move': the surface trails a moving element as liquid rubber.
 *  - 'melt': deferred in the Vue port (falls back to 'morph' with a warning).
 *  - 'bend': effect="move" with the body deforming with velocity.
 */
export type LiquidEffect = 'morph' | 'move' | 'melt' | 'bend';

/** Tuning for effect="bend". */
export interface BendTuning {
  /** Vertical bow strength, 0..1. Default 0.6. */
  vertical?: number;
  /** Horizontal cap deformation, 0..1. Default 0.35. */
  horizontal?: number;
  /** Raw MoveOptions escape hatch, merged last. */
  advanced?: MoveOptions;
}

/** Simple tuning for effect="morph". */
export interface MorphTuning {
  /** Liquid shape-change physics: the surface springs behind size changes. */
  shape?: boolean;
  /** Speed multiplier for the shape physics. */
  speed?: number;
  /** 0..1 — how much the shape physics overshoot and wobble. */
  bounce?: number;
  /** Max px the CONTENT cross-blurs while the liquid is in motion. */
  contentBlur?: number;
  advanced?: {
    evolve?: EvolveOptions;
    /** Shrink the blob by px per side so opaque content covers its own liquid. */
    blobInset?: number;
    /** Px the blob swells back out near a neighbour. */
    bridgeGrow?: number;
  };
}

/** Simple tuning for effect="move". */
export interface MoveTuning {
  /** How tightly the liquid chases the element. */
  springiness?: number;
  /** How much the surface overshoots and wobbles on arrival. */
  wobble?: number;
  /** Velocity stretch of the drop. */
  stretch?: number;
  /** Trailing droplet size. */
  trail?: number;
  /** Raw spring values, merged over the mapped values. */
  advanced?: MoveOptions;
}

import type { MaskFn } from '../engine/renderer/core';
import type { CSSProperties, Ref } from 'vue';

/**
 * Variant for the metal effect.
 * - 'button' (default): pill-shaped baseline with shaderScale 1.6
 * - 'circle': compact circle baseline with shaderScale 1.3
 */
export type MetalFxVariant = 'button' | 'circle';

/** `auto` follows `prefers-color-scheme` and updates live; `dark` / `light` pin. */
export type MetalFxTheme = 'dark' | 'light' | 'auto';

/** Bundled preset names. Each ships both a dark and a light mode block. */
export type MetalFxPreset = 'chromatic' | 'silver' | 'gold';

/**
 * A reflection target. In Vue the natural handle is a template ref, or a
 * ref plus a per-target `strength` multiplier (0..1+).
 */
export type MetalFxReflectionTarget =
  | Ref<HTMLElement | null>
  | { ref: Ref<HTMLElement | null>; strength?: number };

/**
 * Props for the Vue `MetalFx`.
 *
 * Mirrors `MetalFxProps`: `children` is the default slot, `className` /
 * `style` are ordinary attrs (they merge onto the wrapper), and every other
 * attribute falls through to the root element.
 */
export interface MetalFxProps {
  /** Variant — controls the shader sampling scale + ring width. @default 'button' */
  variant?: MetalFxVariant;

  /** Color preset. @default 'chromatic' */
  preset?: MetalFxPreset;

  /** Theme mode. @default 'auto' */
  theme?: MetalFxTheme;

  /** Effect strength (0..1): multiplies shader opacity and glow alpha. @default 1 */
  strength?: number;

  /** Extra multiplier on the glow only, on top of `strength`. @default 1 */
  glowGain?: number;

  /** Freeze this instance's canvas on its last painted frame. @default false */
  paused?: boolean;

  /** Explicit border radius in CSS px; read from the wrapped child when omitted. */
  borderRadius?: number;

  /** Normalize the host element's outer chrome so user styles don't clash with
   *  the metal ring. @default true */
  normalizeHostStyles?: boolean;

  /** Neighbour elements that receive a soft proximity reflection (dark only). */
  reflectionTargets?: ReadonlyArray<MetalFxReflectionTarget>;

  /** Disable the wandering halo overlay. The shader ring still renders. */
  disableGlow?: boolean;

  /** Light rim along the top inside edge of the ring. */
  innerShadow?: boolean | { offsetY?: number; blur?: number; alpha?: number; color?: string };

  /** Override the shader sampling scale. */
  shaderScale?: number;

  /** Override the ring thickness in CSS pixels. */
  ringCssPx?: number;

  /** Master multiplier for every absolute-pixel constant the engine uses. @default 1 */
  scale?: number;

  /** Custom alpha mask painter — keeps the shader only where the mask paints. */
  mask?: MaskFn;

  /** How the glow is placed when `mask` is set. @default 'mask' */
  glowMode?: 'mask' | 'ring';

  /** Forwarded class name for the wrapper element. */
  className?: string;

  /** Forwarded inline styles for the wrapper element. */
  style?: CSSProperties;
}

/** What `<MetalFx>` exposes to a template ref, so composables can reach the
 *  DOM without a second wrapper element. */
export interface MetalFxExposed {
  root: HTMLDivElement | null;
  canvas: HTMLCanvasElement | null;
  content: HTMLDivElement | null;
}

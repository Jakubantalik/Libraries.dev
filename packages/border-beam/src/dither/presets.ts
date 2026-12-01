import type { BorderBeamSize } from '../types';

/** The dither engine's options, as presets name them (see ./engine.ts DEFAULTS). */
export type DitherOptions = Record<string, number | string>;

/** The three looks a dither beam has, one per mood the mood recognition model reads. */
export type DitherMood = 'calm' | 'confused' | 'frustrated';

export interface DitherPreset {
  /** The calm look: the engine's options over its defaults. */
  calm: DitherOptions;
  /** What the confused and frustrated looks change from calm. */
  moods: Record<Exclude<DitherMood, 'calm'>, DitherOptions>;
}

// Each type's dither, each tuned on the element it is made for: sm is the
// comet on a pill, md the edge lenses on a prompt card, line the sweep on a
// search bar, pulse-outside the exhale, and pulse-inner the exhale breathing
// inside the border.

/** The comet: inner rotate on a pill, a thin track, its wash filling the
 *  element, no magnet. */
const SM: DitherPreset = {
  calm: {
    strength: 1.9, magnet: 0, type: 'rotate', region: 'inner', pixelSize: 1, fill: 0.53, duration: 1.4, speed: 0.55,
    depth: 16, stroke: 1.15, wash: 0.65, edgeWidth: 1.15, head: 0.55, lean: 0.59, arc: 0.46, unequal: 0.35, track: 2,
    halo: 1, dust: 0.6, doneFade: 0.35, brightness: 1.35, saturation: 1.95,
  },
  moods: {
    confused: {
      strength: 0.85, density: 0.7, speed: 0.385, head: 0.44, swing: 0.7, wander: 0.7, unequal: 0.561, halo: 0.85,
      dust: 0.88, dustAmount: 0.6,
    },
    frustrated: {
      strength: 0.7, density: 0.45, whiten: 0.4, head: 0.275, swing: 0.4, wander: 0.4, unequal: 0.396, halo: 0.6,
      dust: 0.66, dustAmount: 0.35, brightness: 1.08, saturation: 0.3,
    },
  },
};

/** Edge lenses: inner rotate along the border, each colour its own lens.
 *  Confused looks as calm does; frustrated thins the edge and slows. */
const MD: DitherPreset = {
  calm: {
    magnet: 0.6, type: 'rotate', region: 'inner', pixelSize: 0.7, whiten: 1.3, duration: 2.8, depth: 71, stroke: 1.15, wash: 0.35,
    edgeWidth: 1.8, lean: 0.51, arc: 0.58, unequal: 1, track: 1, ghost: 'all', ghostAlpha: 0, halo: 0.8, dust: 1.45,
    doneFade: 0.35, brightness: 1.45,
  },
  moods: {
    confused: {},
    frustrated: { strength: 0.65, opacity: 0.9, speed: 0.8, levels: 5, edgeWidth: 0.4, saturation: 0.65 },
  },
};

/** The line: a glow sweeping the bottom edge, rays rising, a white dot at its foot. */
const LINE: DitherPreset = {
  calm: {
    strength: 1.5, opacity: 0.86, magnetReach: 1.25, type: 'line', region: 'inner', pixelSize: 0.9, fill: 0.53,
    duration: 3.1, depth: 69, stroke: 0.9, wash: 0.65, edgeWidth: 1.3, arc: 0.46, headSize: 0.65, glowHeight: 0.3,
    rayHeight: 0.6, bloom: 1.05, halo: 1, dust: 0.85, dustSize: 0.7, brightness: 1.35,
  },
  moods: {
    confused: {
      strength: 1.275, magnet: 0.42, density: 0.7, speed: 0.7, head: 0.72, rayHeight: 0.51, bloom: 0.84, halo: 0.85,
      dust: 0.68, dustAmount: 0.6,
    },
    frustrated: {
      strength: 1.05, magnet: 0, density: 0.45, whiten: 0.4, speed: 0.45, head: 0.45, glowHeight: 0.255, rayHeight: 0.42,
      bloom: 0.525, halo: 0.6, dust: 0.51, dustAmount: 0.35, brightness: 1.08, saturation: 0.66,
    },
  },
};

/** The exhale: the outside pulse, its blobs drifting and swelling, never
 *  going out; its dust drifts out from the centre, and now and then a quiet
 *  wave runs out through it. */
const EXHALE = {
  strength: 1.6, offset: 3, gap: 4, type: 'pulse', region: 'outer', pixelSize: 1.22, fill: 0.4, whiten: 0.45,
  duration: 2.6, speed: 0.9, depth: 18, stroke: 1.05, wash: 1.35, edgeWidth: 0.75, falloff: 3.4, head: 1.05,
  headSize: 1.6, spread: 2, blobSoftness: 1.05, swing: 1.2, wander: 1.3, hide: 0.2, unequal: 1, ghostSize: 0.23,
  halo: 0.95, dust: 4, dustDrift: 22, dustAmount: 4, dustScatter: 1.4, dustRadial: 1, quake: 2.2, quakeEvery: 3.4,
  quakeSpeed: 38, quakeWidth: 9, hueRange: 4, brightness: 1.65, saturation: 1.1, pad: 33,
};
const EXHALE_MOODS: DitherPreset['moods'] = {
  confused: {
    strength: 0.7, opacity: 0.73, magnet: 0.42, density: 0.7, speed: 0.63, head: 0.84, swing: 0.84, wander: 0.91,
    unequal: 0.85, halo: 0.807, dust: 3.2, dustAmount: 2.4, quake: 1.1,
  },
  frustrated: {
    strength: 1.12, opacity: 0.7, magnet: 0, density: 1.1, whiten: 0.18, speed: 0.405, head: 0.525, swing: 0.48,
    wander: 0.52, unequal: 0.6, halo: 0.57, dust: 2.4, dustDrift: 11, dustAmount: 1.4, brightness: 1.32, saturation: 0.6,
    quake: 0.6,
  },
};

const PULSE_OUTSIDE: DitherPreset = { calm: EXHALE, moods: EXHALE_MOODS };

/** The exhale inside the border: the same breathing, reaching in, its dust drifting inward. */
const PULSE_INNER: DitherPreset = {
  calm: {
    ...EXHALE, region: 'inner', offset: 0, gap: 0, strength: 1, pixelSize: 1, fill: 0.5, depth: 20, falloff: 2.6,
    stroke: 0.9, wash: 0.8, dust: 2, dustDrift: -10, dustAmount: 2, dustRadial: 0, quake: 0,
  },
  moods: {
    confused: { ...EXHALE_MOODS.confused, strength: 0.9, dust: 1.6, dustAmount: 1.2, quake: 0 },
    frustrated: { ...EXHALE_MOODS.frustrated, strength: 0.8, density: 0.8, dust: 1.2, dustDrift: -6, dustAmount: 0.7, quake: 0 },
  },
};

export const DITHER_PRESETS: Record<BorderBeamSize, DitherPreset> = {
  sm: SM,
  md: MD,
  line: LINE,
  'pulse-outside': PULSE_OUTSIDE,
  'pulse-inner': PULSE_INNER,
};

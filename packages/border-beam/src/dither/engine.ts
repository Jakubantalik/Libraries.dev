// @ts-nocheck -- plain JavaScript in a .ts file; typed at its edge by ./index.ts.
/**
 * Border Beam's dither look.
 *
 * The beam's light (the rotating beam, the line and the pulses) is sampled
 * on a grid of small square pixels instead of being painted as CSS
 * gradients, and each pixel is drawn the way voice-glow's `look="dither"`
 * draws its own:
 *
 * - on or off by a 4×4 ordered (Bayer) dither of the light,
 * - in the blended colour cut to a few levels per channel on the same
 *   threshold, so the steps between hues dither instead of banding,
 * - brighter toward white where the light is strongest,
 * - a quarter-size copy of the picture beneath it, blurred into a halo,
 * - dust where the light has been, and a magnet: the few lit pixels nearest
 *   the pointer fly to it and spring home.
 *
 * When the work is done (complete()), the light fades out. A success plugin
 * (setSuccess, from Libraries Pro) can take that moment over: it can shed the
 * beam's pixels as it moves (beginShed) and draw what they become.
 *
 * The geometry (palette blob places and sizes, conic stops, the pulse's
 * oscillators) is border-beam's own, from ../styles.ts.
 */

const DPR_MAX = 2;
/** Cell pitch at pixel size 1, px (voice's DITHER_CELL). */
const CELL = 3.2;
/** How bright a cell must be lit to leave dust. */
const DUST_MIN_V = 0.3;
/** The halo canvas's size against the picture's. */
const GLOW_DOWNSCALE = 4;

const TAU = Math.PI * 2;
/** Pulse: how far its hue sways either side, degrees. */
const PULSE_HUE_SWAY = 22;
// The magnet, as voice-glow's pixel looks have it (pixel.ts): the few lit
// pixels nearest the pointer leave their places and fly toward it, each on
// a spring of its own, and spring home with a little overshoot as it moves
// on. A pixel's mass varies a hair, so no two travel alike.
/** How far from the pointer a pixel can be caught, at full strength, px. */
const MAGNET_REACH = 140;
/** At most this many pixels fly at once (at full strength). */
const MAGNET_COUNT = 16;
/** Share of the way to the pointer the nearest caught pixel travels. */
const MAGNET_PULL = 0.95;
/** Spring stiffness (per unit mass) and damping, a little under critical. */
const MAGNET_K = 170;
const MAGNET_DAMP = 13;
const reducedMotion = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** A fixed 0–1 value per cell, so a cell's choices hold from frame to frame. */
export function hash(c, r) {
  let h = Math.imul(c, 0x27d4eb2d) ^ Math.imul(r, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// ── Border-beam geometry ────────────────────────────────────────────────

/** The nine palette blobs: centre (fraction of the box) and radii, px. */
/** Rotate: the deepest lens, × the edge's width. */
const LENS_DEPTH = 1.7;
export const RING = [
  [0.33, -0.074, 70, 40],
  [0.12, -0.05, 60, 35],
  [0.021, 0.683, 40, 70],
  [0.021, 0.683, 20, 35],
  [0.744, 1, 180, 32],
  [0.55, 1, 85, 26],
  [0.939, 0, 74, 32],
  [1, 0.271, 26, 42],
  [1, 0.271, 52, 48],
];

export const PALETTES = {
  colorful: [[255, 50, 100], [40, 140, 255], [50, 200, 80], [30, 185, 170], [100, 70, 255], [40, 140, 255], [255, 120, 40], [240, 50, 180], [180, 40, 240]],
  ocean: [[100, 80, 220], [60, 120, 255], [80, 100, 200], [50, 140, 220], [120, 80, 255], [70, 130, 255], [140, 100, 240], [90, 110, 230], [130, 70, 255]],
  sunset: [[255, 80, 50], [255, 160, 40], [255, 120, 60], [255, 200, 50], [255, 100, 80], [255, 180, 60], [255, 60, 60], [255, 140, 50], [255, 90, 70]],
  forest: [[46, 160, 90], [30, 190, 120], [70, 180, 70], [20, 150, 130], [90, 200, 80], [40, 170, 110], [120, 210, 70], [35, 145, 100], [60, 195, 140]],
  candy: [[240, 70, 170], [255, 90, 140], [215, 60, 200], [255, 110, 180], [200, 80, 240], [250, 60, 150], [230, 120, 220], [245, 85, 165], [210, 70, 230]],
  ice: [[90, 200, 240], [60, 175, 230], [130, 220, 250], [70, 190, 215], [110, 210, 255], [50, 165, 220], [150, 230, 250], [85, 195, 235], [65, 180, 245]],
  gold: [[240, 190, 60], [255, 210, 90], [225, 165, 40], [250, 200, 70], [255, 225, 120], [230, 175, 50], [245, 205, 85], [215, 155, 35], [255, 215, 100]],
  mono: [[180, 180, 180], [140, 140, 140], [160, 160, 160], [130, 130, 130], [170, 170, 170], [150, 150, 150], [190, 190, 190], [145, 145, 145], [165, 165, 165]],
};

/** Quadrants of the pulse's opacity oscillators. */
const TL = 0, TR = 1, BL = 2, BR = 3;
/** Each ring blob's breathing region (1–3) and quadrant (PULSE_RING_MAP). */
const RING_MAP = [[1, TL], [2, TL], [3, BL], [1, BL], [2, BR], [3, BR], [1, TR], [2, TR], [3, TR]];
/** pulse-inner's ring sizes (PULSE_INNER_SIZES). */
const INNER_SIZES = [[65, 35], [55, 30], [35, 65], [15, 30], [173, 28], [80, 22], [69, 28], [22, 38], [47, 44]];
/** pulse-outside's edge-hugging core and its wider bloom: [colour, region, quadrant, w, h, x, y]. */
const OUTER_CORE = [
  [0, 1, TL, 80, 19, 0.27, 0], [6, 2, TR, 74, 11, 0.73, -0.01], [7, 3, TR, 15, 44, 1, 0.33], [8, 1, BR, 19, 38, 1.01, 0.72],
  [4, 2, BR, 84, 13, 0.67, 1], [1, 3, BL, 60, 21, 0.24, 1.01], [2, 1, BL, 17, 40, 0, 0.6], [3, 2, TL, 13, 32, -0.01, 0.28],
];
const OUTER_BLOOM = [
  [0, 1, TL, 110, 30, 0.27, 0.03], [6, 2, TR, 100, 20, 0.73, 0.01], [7, 3, TR, 26, 62, 1, 0.33], [8, 1, BR, 30, 56, 1.01, 0.72],
  [4, 2, BR, 120, 22, 0.67, 0.99], [1, 3, BL, 88, 32, 0.24, 0.99], [2, 1, BL, 28, 58, 0, 0.6],
];

/** md's conic stops: the window that lets the beam through, and its white head. */
const WINDOW = [[0, 0], [0.3, 0], [0.36, 0.1], [0.44, 0.35], [0.52, 1], [0.8, 1], [0.86, 0.35], [0.92, 0.1], [0.95, 0], [1, 0]];
const HEAD = [[0, 0], [0.54, 0], [0.57, 0.1], [0.6, 0.3], [0.63, 0.6], [0.66, 0.75], [0.69, 0.6], [0.72, 0.3], [0.75, 0.1], [0.78, 0], [1, 0]];

/** border-beam's 'line' (styles.ts generateLineVariantCSS): a glow at the
 *  bottom edge that sweeps left to right, widest mid-way, fading in and out
 *  at the ends, its height breathing; thin rays of colour rise from the
 *  bottom where it passes, and a white dot burns at its foot. */
/** Its colour blobs round the glow's centre: [palette colour, w, h, x offset, y offset], px (lineColorPalettes, colorful dark). */
const LINE_BLOBS = [
  [0, 36, 36, 0, 2], [5, 30, 32, 39, 0], [2, 33, 28, -36, 2], [8, 29, 34, -54, 0], [6, 27, 30, 51, -1],
  [4, 36, 24, 21, 1], [1, 30, 22, -21, 0], [7, 25, 28, 66, 1], [3, 23, 30, -66, -1],
];
/** The bloom's rays, fixed across the element and lit as the glow passes:
 *  [x (share of the width), half-width px, height px, palette colour, clock]
 *  (clock 1 or 2 = spike or spike2, negative = 2 − it). */
const LINE_RAYS = [
  [0.08, 0.8, 92, 0, 1], [0.22, 10, 35, 3, 2], [0.36, 2, 72, 4, -1], [0.5, 14, 28, 6, 2],
  [0.64, 1.2, 85, 2, -2], [0.78, 7, 45, 8, 1], [0.92, 0.6, 60, 1, -1],
];
/** Its keyframes: where the glow is (share of the width), how wide, how
 *  much it shows at the ends; the height's breath; the rays' two clocks. */
const LINE_X = [[0, 0.06], [0.1, 0.15], [0.2, 0.25], [0.3, 0.35], [0.4, 0.44], [0.5, 0.5], [0.6, 0.56], [0.7, 0.65], [0.8, 0.75], [0.9, 0.85], [1, 0.94]];
const LINE_W = [[0, 0.5], [0.1, 0.8], [0.2, 1.1], [0.3, 1.3], [0.4, 1.45], [0.5, 1.5], [0.6, 1.45], [0.7, 1.3], [0.8, 1.1], [0.9, 0.8], [1, 0.5]];
const LINE_EDGE = [[0, 0], [0.125, 0], [0.325, 1], [0.675, 1], [0.875, 0], [1, 0]];
const LINE_H = [[0, 0.8], [0.25, 1.25], [0.55, 0.85], [0.8, 1.3], [1, 0.8]];
const LINE_SPIKE = [[0, 0.8], [0.25, 1.3], [0.5, 0.9], [0.75, 1.4], [1, 0.8]];
const LINE_SPIKE2 = [[0, 1.2], [0.25, 0.7], [0.5, 1.4], [0.75, 0.8], [1, 1.2]];
/** A radial gradient's stops as a function of its normalised distance. */
const ramp = (table, d) => (d >= table[table.length - 1][0] ? 0 : stops(table, d));
const LINE_MASK = [[0, 1], [0.45, 0.5], [1, 0]];
const LINE_BLOOM_MASK = [[0, 1], [0.35, 0.5], [1, 0]];
const LINE_DOT = [[0, 1], [0.2, 0.9], [0.5, 0.5], [1, 0]];
const LINE_AMB = [[0, 0.3], [0.25, 0.12], [0.55, 0.03], [0.8, 0]];
const LINE_HI = [[0, 1], [0.3, 0.32], [0.65, 0]];

/** Mosaic (voice-glow Pro's): glyph sizes by brightness, as a share of the
 *  cell; below MOSAIC_MIN a cell is empty. */
const MOSAIC_SIZES = [0.28, 0.42, 0.56, 0.7, 0.84, 0.98];
const MOSAIC_MIN = 0.05;
/** Glyph kinds: dot, square, plus, ring, diamond, bars, frame; the ones with
 *  holes are filled even-odd. */
const GLYPHS = 7;
const GLYPH_EVENODD = [false, false, false, true, true, false, true];

/** A glyph of `kind`, centred on (x, y), `s` across, added to `path`. */
function glyph(path, kind, x, y, s) {
  const r = s / 2;
  switch (kind) {
    case 0:
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, TAU);
      break;
    case 1:
      path.rect(x - r, y - r, s, s);
      break;
    case 2: {
      const t = s * 0.34;
      path.rect(x - r, y - t / 2, s, t);
      path.rect(x - t / 2, y - r, t, (s - t) / 2);
      path.rect(x - t / 2, y + t / 2, t, (s - t) / 2);
      break;
    }
    case 3:
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, TAU);
      path.moveTo(x + r * 0.62, y);
      path.arc(x, y, r * 0.62, 0, TAU);
      path.moveTo(x + r * 0.3, y);
      path.arc(x, y, r * 0.3, 0, TAU);
      break;
    case 4:
      path.rect(x - r, y - r, s, s);
      path.moveTo(x, y - r * 0.82);
      path.lineTo(x + r * 0.82, y);
      path.lineTo(x, y + r * 0.82);
      path.lineTo(x - r * 0.82, y);
      path.closePath();
      path.moveTo(x, y - r * 0.42);
      path.lineTo(x + r * 0.42, y);
      path.lineTo(x, y + r * 0.42);
      path.lineTo(x - r * 0.42, y);
      path.closePath();
      break;
    case 5: {
      const t = s / 5;
      for (let k = 0; k < 3; k++) path.rect(x - r, y - r + k * 2 * t, s, t);
      break;
    }
    default: {
      path.rect(x - r, y - r, s, s);
      const i1 = r * 0.6;
      path.rect(x - i1, y - i1, i1 * 2, i1 * 2);
      const i2 = r * 0.28;
      path.rect(x - i2, y - i2, i2 * 2, i2 * 2);
    }
  }
}

/** Mosaic: the glyph a cell draws, picked by each blob's share of its
 *  light (squared) against the cell's own fixed draw, so where two colours
 *  meet their glyphs interleave instead of meeting on a line. */
function pickGlyph(w, c, r) {
  let sum = 0;
  for (let i = 0; i < w.length; i++) sum += w[i] * w[i];
  if (!(sum > 1e-9)) return 0;
  let pick = hash(c + 41, r + 7) * sum;
  for (let i = 0; i < w.length; i++) {
    pick -= w[i] * w[i];
    if (pick <= 0) return i % GLYPHS;
  }
  return (w.length - 1) % GLYPHS;
}

function stops(table, f) {
  for (let i = 1; i < table.length; i++) {
    if (f <= table[i][0]) {
      const [f0, v0] = table[i - 1];
      const [f1, v1] = table[i];
      return v0 + ((v1 - v0) * (f - f0)) / Math.max(1e-6, f1 - f0);
    }
  }
  return 0;
}

/** The window with its tail pulled in toward the head (`lean`, 0–1): a comet
 *  whose fading tail the dust takes over. */
function leanWindow(lean) {
  if (lean <= 0) return WINDOW;
  return WINDOW.map(([f, v]) => {
    if (f > 0 && f < 0.6) return [f + (0.6 - f) * 0.72 * lean, v];
    // The front sharpens a little too.
    if (f > 0.8 && f < 1) return [0.8 + (f - 0.8) * (1 - 0.45 * lean), v];
    return [f, v];
  });
}

// ── Colour: the stylesheet's filter chain (hue-rotate, brightness, saturate) ──

function hueMatrix(deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

function saturateMatrix(s) {
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
  ];
}

function mul3(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ── Options ─────────────────────────────────────────────────────────────

export const DEFAULTS = {
  /** The whole effect's strength: scales all of its light, × 1. */
  strength: 1,
  /** The whole effect's opacity, 0–1: pixels, dust and halo fade together,
   *  none of them turning off (Strength lights fewer pixels instead). */
  opacity: 1,
  /** Where the effect sits, px: the light is drawn round the element's box
   *  grown by this much (+, further out) or shrunk (−, closer in). Outside
   *  light never covers the element; inside light never leaves it. */
  offset: 0,
  /** Clear space kept between the element's border and the effect, px: no
   *  pixel, dust or halo shows within it. */
  gap: 0,
  /** The magnet, 0–1 (voice-glow's pixelMagnet): the few lit pixels nearest
   *  the pointer (up to sixteen at 1) fly toward it and spring home as it
   *  moves on. 0 turns it off; off under prefers-reduced-motion. Outside,
   *  they gather at the element's border and never cross onto it. */
  magnet: 0.7,
  /** How far from the pointer a pixel can be caught, × voice's 140 px. */
  magnetReach: 1,
  /** 'rotate' (md's travelling beam), 'pulse' (pulse-outside's breathing)
   *  or 'line' (border-beam's line: a glow sweeping the bottom edge). */
  type: 'rotate',
  /** Where the light lives: 'inner' (inside the border) or 'outer' (outside it). */
  region: 'inner',
  palette: 'colorful',
  theme: 'dark',
  /** Pixel pitch, × voice's 3.2 px. */
  pixelSize: 0.8,
  /** 'dither' (on/off by the Bayer threshold), 'halftone' (size by light)
   *  or 'mosaic' (voice-glow Pro's mosaic: a glyph per cell, its shape the
   *  blob that lights it most, its size by how bright it is there). */
  style: 'dither',
  /** Each pixel's shape: 'square' or 'round'. */
  shape: 'square',
  /** A pixel's size within its cell, the rest is the gap between them. */
  fill: 0.77,
  /** How readily pixels light: > 1 lights more of the dither, < 1 fewer. */
  density: 1,
  /** Colour levels per channel (voice's 6). */
  levels: 6,
  /** How far the brightest light and the head go toward white. */
  whiten: 1,
  /** Seconds per turn (rotate) or the breath's base period (pulse, 2.3 = default). */
  duration: 1.96,
  speed: 1,
  /** How far the light reaches from the border, px (inner wash or outer bloom). */
  depth: 28,
  /** The edge stroke's brightness, and the wash's. */
  stroke: 0.85,
  wash: 0.7,
  /** The edge stroke's thickness, in cells. */
  edgeWidth: 1.25,
  /** The wash's falloff curve: < 1 holds its light further out, > 1 hugs the edge. */
  falloff: 1,
  /** The white head's brightness (rotate), or the pulse's wandering
   *  highlights: two bright spots that glide round through the glow. */
  head: 0.9,
  /** Rotate: pulls the window's tail in toward the head, 0–1. */
  lean: 0,
  /** Rotate: 'cw' or 'ccw'. */
  direction: 'cw',
  /** Rotate: how many beams chase round the border. */
  beams: 1,
  /** Rotate: the beam's length, × md's window. */
  arc: 1,
  /** Rotate: the white head's length, × md's. */
  headSize: 1,
  /** Line: the glow's height and the rays' height, × border-beam's. */
  glowHeight: 1,
  rayHeight: 1,
  /** Pulse: blob size multiplier. */
  spread: 1.5,
  /** Pulse: how soft each blob's edge is (1 = border-beam's blur). */
  blobSoftness: 1,
  /** Pulse: how much the blobs grow and shrink as they breathe, × pulseParams'. */
  swing: 1,
  /** Pulse: how far the blobs wander, × pulseParams'. */
  wander: 1,
  /** Pulse outside: the wide bloom under the edge-hugging core, × its opacity. */
  bloom: 1,
  /** Pulse: how far the glow dims as it breathes out, 0–1. At 0 it never
   *  hides: the blobs only drift, swell and change colour. */
  hide: 1,
  /** Pulse: how uneven the glow is, 0–1: blobs fade in and out on their
   *  own, quadrants dip nearly dark, and the reach swells in patches. */
  unequal: 0,
  /** Only an edge track this many cells deep is drawn (0 = no track). The
   *  track and the edge line keep each other's width: widen either and the
   *  lit band widens with it. */
  track: 0,
  /** Ghost grid: 'near' (where the light is, voice's), 'all' (the whole region), 'off'. */
  ghost: 'near',
  /** The ghost grid's opacity and its pixels' size, × a lit pixel's. */
  ghostAlpha: 0.16,
  ghostSize: 0.42,
  /** Halo strength, 0–1.5. */
  halo: 0.6,
  /** The halo's blur, × the default (7 px × √pixel size), and its saturation. */
  haloBlur: 1,
  haloSaturate: 1.3,
  /** Dust: seconds for the charge to fall to a third (0 = off). */
  dust: 0,
  /** Dust drift along the border's normal, px over the speck's life (+ out, − in). */
  dustDrift: 0,
  /** How much dust: dimmer light leaves it, more of it shows (1 = voice's). */
  dustAmount: 1,
  /** How far a drifting speck strays sideways, as a share of its drift. */
  dustScatter: 0.6,
  /** Which way dust drifts: 0 along the border's normal, 1 straight out from
   *  the element's centre. */
  dustRadial: 0,
  /** Quake: every so often a wave runs out from the element, a small ripple
   *  through the dust that pushes each speck it passes and lights it a
   *  little. Its height, px (0 = off), the seconds between waves, how fast
   *  it travels (px/s) and how wide it is (px). */
  quake: 0,
  /** How much the lit pixels ride the wave too, 0–1 (0 = only the dust). */
  quakePixels: 0,
  /** A tremor as each wave starts, px (0 = none): everything shakes. */
  quakeShake: 0,
  quakeEvery: 3.2,
  quakeSpeed: 40,
  quakeWidth: 10,
  /** Completed (complete()): the light fades out over this many seconds.
   *  A success plugin can play its own moment instead. */
  doneFade: 0.5,
  /** A speck's size, × a pixel's. */
  dustSize: 0.8,
  /** Hue drift: degrees each side (rotate), or the seconds of one sway
   *  (pulse, ±PULSE_HUE_SWAY°; 0 = static). */
  hueRange: 30,
  /** Overall brightness and saturation, as the beam's filter. */
  brightness: 1.3,
  saturation: 1.2,
  /** Room around the element for the outside light, px. */
  pad: 44,
};

/** The options layout() reads: changing one rebuilds the grid. */
export const LAYOUT_KEYS = ['region', 'pad', 'offset', 'gap', 'pixelSize', 'palette', 'lean', 'theme', 'depthMax', 'edgeWidthMax', 'trackMax'];
/** How far the light reaches: these ease from frame to frame (a mood's
 *  thinner edge narrows smoothly). The grid's cells are laid out for the
 *  furthest any look reaches (depthMax, edgeWidthMax, trackMax when given),
 *  so only going past that lays them out again. */
const REACH_KEYS = ['depth', 'edgeWidth', 'track'];
/** The options the halo's CSS is built from. */
const HALO_KEYS = ['haloBlur', 'haloSaturate'];

// ── The shared loop ─────────────────────────────────────────────────────

const instances = new Set();
let raf = 0;
let last = 0;

function loop(ts) {
  if (!instances.size) {
    raf = 0;
    return;
  }
  raf = requestAnimationFrame(loop);
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
  last = ts;
  instances.forEach((inst) => {
    if (!inst.visible) return;
    // Paused: the picture holds, redrawn only when its options or size change.
    if (!inst.paused) inst.frame(dt);
    else if (inst.dirty) {
      inst.dirty = false;
      inst.frame(0);
    }
  });
}

function startLoop() {
  if (!raf) {
    last = 0;
    raf = requestAnimationFrame(loop);
  }
}

const io =
  typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const inst = e.target.__beamDither;
            if (inst) inst.visible = e.isIntersecting;
          }
        },
        { rootMargin: '120px' }
      )
    : null;

// ── An instance ─────────────────────────────────────────────────────────

export function beamDither(host, options = {}) {
  const inst = new BeamDither(host, options);
  instances.add(inst);
  startLoop();
  return inst;
}

class BeamDither {
  constructor(host, options) {
    this.host = host;
    this.o = { ...DEFAULTS, ...options };
    this.visible = true;
    this.t = Math.random() * 20;
    this.fadeIn = 0;
    // Completed: the light fades out (lightK to 0), or a success plugin plays
    // its moment; resumed, the light fades back in.
    this.done = false;
    this.lightK = 1;
    this.success = null;
    this.paused = false;
    this.dirty = true;

    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const layer = document.createElement('div');
    layer.setAttribute('data-beam-dither', '');
    layer.style.cssText = 'position:absolute;pointer-events:none;';
    const halo = document.createElement('canvas');
    halo.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    layer.append(halo, canvas);
    host.append(layer);
    this.layer = layer;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.haloCanvas = halo;
    this.haloCtx = halo.getContext('2d');

    // The magnet follows the pointer wherever it is over the effect, the
    // room outside the element included. Passive, on the window.
    this.pointer = null;
    // The caught few: cell → slot, and each slot's pull and the place it is
    // pulled from (a pixel's home, or a dust speck's drifted spot).
    this.caught = new Map();
    this.cPull = new Float32Array(MAGNET_COUNT);
    this.cBx = new Float32Array(MAGNET_COUNT);
    this.cBy = new Float32Array(MAGNET_COUNT);
    this.mMoving = false;
    this.onPointer = (e) => {
      if (!(this.o.magnet > 0) || e.type === 'pointerleave' || e.type === 'blur') {
        this.pointer = null;
        return;
      }
      const r = this.layer.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      this.pointer = x >= 0 && y >= 0 && x <= r.width && y <= r.height ? { x, y } : null;
    };
    addEventListener('pointermove', this.onPointer, { passive: true });
    addEventListener('pointerdown', this.onPointer, { passive: true });
    addEventListener('blur', this.onPointer);
    document.documentElement.addEventListener('pointerleave', this.onPointer, { passive: true });

    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(host);
    host.__beamDither = this;
    io?.observe(host);
    this.layout();
  }

  set(options) {
    const prev = this.o;
    this.o = { ...this.o, ...options };
    this.dirty = true;
    // Only what the grid is built from needs a new layout; anything else
    // (timing, light, reach within the laid-out bound, dust) applies on the
    // next frame and keeps the dust.
    const o = this.o;
    const lb = this.lb;
    const reachOut = REACH_KEYS.some((k) => prev[k] !== o[k] && (!lb || o[k] > lb[k] || o[k + 'Max'] == null));
    if (reachOut || LAYOUT_KEYS.some((k) => prev[k] !== o[k])) this.layout();
    else if (HALO_KEYS.some((k) => prev[k] !== this.o[k])) this.styleHalo();
  }

  styleHalo() {
    const o = this.o;
    const blur = 7 * Math.sqrt(o.pixelSize) * o.haloBlur;
    this.haloCanvas.style.filter = `blur(${blur.toFixed(1)}px) saturate(${o.haloSaturate})`;
    this.haloCanvas.style.mixBlendMode = o.theme === 'dark' ? 'plus-lighter' : 'normal';
  }

  destroy() {
    instances.delete(this);
    if (!instances.size && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    removeEventListener('pointermove', this.onPointer);
    removeEventListener('pointerdown', this.onPointer);
    removeEventListener('blur', this.onPointer);
    document.documentElement.removeEventListener('pointerleave', this.onPointer);
    this.ro.disconnect();
    io?.unobserve(this.host);
    this.layer.remove();
    this.success?.destroy?.();
    this.success = null;
    delete this.host.__beamDither;
  }

  /** Sizes the canvases and lays out the grid, with each cell's fixed facts:
   *  its distance from the border, the border's normal there, its angle
   *  around the centre (for the conic window) and its base colour. */
  layout() {
    this.dirty = true;
    const o = this.o;
    const prevCols = this.cols;
    const prevRows = this.rows;
    const w = this.host.offsetWidth;
    const h = this.host.offsetHeight;
    if (!w || !h) return;
    const cs = getComputedStyle(this.host);
    const R = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, w / 2, h / 2);
    const outer = o.region === 'outer';
    // Room: moving the effect out grows it too, so the glow is never cut.
    const pad = outer ? o.pad + Math.max(0, o.offset || 0) : 0;
    const lw = w + pad * 2;
    const lh = h + pad * 2;
    // The layer covers the element's border box (its size, w × h) plus the
    // room: absolute insets are measured from inside the border, so they
    // reach back out over it.
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const bb = parseFloat(cs.borderBottomWidth) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    this.border = { bt, br, bb, bl };
    Object.assign(this.layer.style, {
      // Outside, the light sits under the element (its container must be a
      // stacking context, e.g. isolation: isolate); inside, over its face.
      zIndex: outer ? '-1' : '3',
      inset: `${-pad - bt}px ${-pad - br}px ${-pad - bb}px ${-pad - bl}px`,
      borderRadius: outer ? '0' : `${R}px`,
      overflow: outer ? 'visible' : 'hidden',
    });
    // Outside, the halo's blur must not spill over the element's face: it is
    // masked by the element's own rounded shape, cut out.
    // With a gap, the cut-out grows by it, so the halo keeps clear too.
    const gap = Math.max(0, o.gap || 0);
    let holeMask = '';
    if (outer) {
      const rr = Math.max(0, R - 1 + gap);
      const X0 = pad - gap;
      const Y0 = pad - gap;
      const X1 = pad + w + gap;
      const Y1 = pad + h + gap;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${lw}" height="${lh}">` +
        `<path fill-rule="evenodd" d="M0 0H${lw}V${lh}H0Z M${X0 + rr} ${Y0}H${X1 - rr}A${rr} ${rr} 0 0 1 ${X1} ${Y0 + rr}V${Y1 - rr}A${rr} ${rr} 0 0 1 ${X1 - rr} ${Y1}H${X0 + rr}A${rr} ${rr} 0 0 1 ${X0} ${Y1 - rr}V${Y0 + rr}A${rr} ${rr} 0 0 1 ${X0 + rr} ${Y0}Z"/></svg>`;
      holeMask = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 100% 100% no-repeat`;
    }
    this.haloCanvas.style.mask = holeMask;
    this.haloCanvas.style.webkitMask = holeMask;
    // The pixels too: none ever shows on the element's face, even through a
    // see-through surface.
    this.canvas.style.mask = holeMask;
    this.canvas.style.webkitMask = holeMask;
    this.styleHalo();

    const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(lw * dpr);
    this.canvas.height = Math.round(lh * dpr);
    this.dpr = dpr;
    const gw = Math.max(1, Math.ceil(lw / GLOW_DOWNSCALE));
    const gh = Math.max(1, Math.ceil(lh / GLOW_DOWNSCALE));
    this.haloCanvas.width = gw;
    this.haloCanvas.height = gh;

    const cell = CELL * o.pixelSize;
    const cols = Math.ceil(lw / cell);
    const rows = Math.ceil(lh / cell);
    const x0 = (lw - cols * cell) / 2;
    const y0 = (lh - rows * cell) / 2;
    Object.assign(this, { w, h, R, pad, lw, lh, cell, cols, rows, x0, y0 });

    // The cells worth visiting: within the light's reach of the border, for
    // the furthest any look reaches. The track's band is cut per frame.
    const lbE = Math.max(o.edgeWidth, o.edgeWidthMax ?? 0);
    const lbT = Math.max(o.track, o.trackMax ?? 0);
    const lbD = Math.max(o.depth, o.depthMax ?? 0);
    this.lb = { depth: lbD, edgeWidth: lbE, track: lbT };
    const track = lbT > 0 ? Math.max(lbT, lbE + 0.75) * cell : 0;
    // Rotate: the deepest blob's lens reaches past the edge's own width
    // (and past the track: its ghost grid stays in the track).
    const lens = o.type === 'rotate' ? cell * Math.max(0.2, lbE, track ? lbT - 0.75 : 0) * LENS_DEPTH : 0;
    const reach = Math.max(lbD, lbE * cell, track, lens) + cell * 2;
    const idx = [];
    const cx = w / 2;
    const cy = h / 2;
    // Position: the effect's own box, the element's grown or shrunk by
    // `offset`. Distances, normals and blob places are all measured from it.
    const off = Math.max(-(Math.min(w, h) / 2 - 1), o.offset || 0);
    const vw = w + off * 2;
    const vh = h + off * 2;
    const vR = Math.max(0, Math.min(R + off, vw / 2, vh / 2));
    const hx = vw / 2 - vR;
    const hy = vh / 2 - vR;
    // The element's own box, so the light keeps to its side of the border.
    const ehx = w / 2 - R;
    const ehy = h / 2 - R;
    // How far a pixel's centre must sit from the border: half a cell, so
    // it never overlaps the element, plus the gap.
    const clearOut = gap + cell * 0.55;
    const clearIn = gap + cell * 0.55;
    Object.assign(this, { off, vw, vh });
    const n = cols * rows;
    this.sd = new Float32Array(n);
    this.ed = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.ang = new Float32Array(n);
    this.base = new Float32Array(n * 3);
    this.has = new Float32Array(n);
    this.hasIn = new Float32Array(n);
    this.hasE = new Float32Array(n);
    this.bump = new Float32Array(n);
    this.bumpB = new Float32Array(n);
    this.dIn = new Float32Array(n);
    this.gk = new Uint8Array(n);
    const ringW = new Float32Array(RING.length);
    // Blob radii scaled to the element (as pulse-outside measures it), so the
    // colours keep their places on any size.
    const sx = Math.max(0.35, Math.min(4, vw / 350));
    const sy = Math.max(0.35, Math.min(4, vh / 140));
    // The lenses, scaled the same way, so a small element still has gaps
    // between them; the deepest on the top and bottom, and on the sides, sets
    // the full depth there.
    let deepV = 1;
    let deepH = 1;
    for (const [, py, bw, bh] of RING) {
      if (py <= 0.05 || py >= 0.95) deepV = Math.max(deepV, bh * sy);
      else deepH = Math.max(deepH, bw * sx);
    }
    const pal = PALETTES[o.palette] || PALETTES.colorful;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const m = r * cols + c;
        const ex = x0 + (c + 0.5) * cell - pad;
        const ey = y0 + (r + 0.5) * cell - pad;
        const dx = ex - cx;
        const dy = ey - cy;
        const qx = Math.abs(dx) - hx;
        const qy = Math.abs(dy) - hy;
        const ox = Math.max(qx, 0);
        const oy = Math.max(qy, 0);
        const len = Math.hypot(ox, oy);
        const sd = len + Math.min(Math.max(qx, qy), 0) - vR;
        this.sd[m] = sd;
        const eqx = Math.abs(dx) - ehx;
        const eqy = Math.abs(dy) - ehy;
        const esd = Math.hypot(Math.max(eqx, 0), Math.max(eqy, 0)) + Math.min(Math.max(eqx, eqy), 0) - R;
        // The edge line stays on the element's own border, wherever the
        // effect has been moved to (outside, from the first ring clear of it).
        // With a gap, the first ring clear of the gap is the edge.
        this.ed[m] = outer ? Math.max(0, esd - clearOut) : gap > 0 ? Math.max(0, -esd - clearIn) : Math.abs(esd);
        if (len > 0) {
          this.nx[m] = (ox / len) * Math.sign(dx);
          this.ny[m] = (oy / len) * Math.sign(dy);
        } else if (qx > qy) {
          this.nx[m] = Math.sign(dx);
        } else {
          this.ny[m] = Math.sign(dy);
        }
        // CSS conic angle: clockwise from the top, as a fraction of a turn.
        this.ang[m] = ((Math.atan2(dx, -dy) / (Math.PI * 2)) + 1) % 1;
        const d = outer ? sd : -sd;
        // Between the element and a moved border the light holds at its
        // border's strength, so the effect still meets the element.
        // Outside, a pixel never overlaps the element: its centre sits at
        // least half a cell clear of the border.
        const inReach = outer
          ? sd < reach && esd > clearOut && esd < pad - cell
          : -sd < reach && (gap > 0 ? esd < -clearIn : esd < cell * 0.4);
        if (!inReach) continue;
        idx.push(m);
        // How far in (or out) from the border: the track is cut from it.
        this.dIn[m] = d;
        // The cell's colour: every blob pulls on it, nearest hardest, as the
        // beam's blurs run its colours together; its presence is how far
        // inside a blob it sits.
        // md's own shape: its stroke is these blobs at their own sizes
        // (radial, colour to transparent), its inner glow the same at 0.9,
        // so the light shows where a blob is and not between them.
        let wr = 0, wg = 0, wb = 0, ws = 0, keep = 1, keepIn = 1, keepE = 1, bump = 0, bumpB = 0;
        // The border point the cell sits over: how much blob is there sets
        // how thick the edge light is at this place, as md's blobs reach in
        // deep at their centres and taper to nothing between them.
        const ebx = ex + off - this.nx[m] * esd;
        const eby = ey + off - this.ny[m] * esd;
        for (let i = 0; i < RING.length; i++) {
          const [px, py, bw, bh] = RING[i];
          const bx = ex + off - px * vw;
          const by = ey + off - py * vh;
          const u = bx / (bw * sx * 1.4);
          const v = by / (bh * sy * 1.4);
          const dd = u * u + v * v;
          const wt = Math.exp(-2.2 * dd);
          ringW[i] = wt;
          wr += pal[i][0] * wt;
          wg += pal[i][1] * wt;
          wb += pal[i][2] * wt;
          ws += wt;
          keep *= 1 - clamp01(1 - Math.hypot(bx / bw, by / bh));
          keepIn *= 1 - clamp01(1 - Math.hypot(bx / (bw * 0.9), by / (bh * 0.9)));
          const eu = (ebx - px * vw) / (bw * sx);
          const ev = (eby - py * vh) / (bh * sy);
          keepE *= 1 - clamp01(1 - Math.hypot(eu, ev));
          // Each blob its own bump of depth: as deep as the blob reaches in
          // from its edge, highest at its centre and falling off fast, so
          // the light's inner rim swells and dips blob by blob instead of
          // running parallel to the border.
          const tb = py <= 0.05 || py >= 0.95;
          const gb = Math.exp(-3.2 * (eu * eu + ev * ev));
          const g = gb * (tb ? (bh * sy) / deepV : (bw * sx) / deepH);
          if (g > bump) bump = g;
          if (gb > bumpB) bumpB = gb;
        }
        ws = Math.max(1e-6, ws);
        this.base[m * 3] = wr / ws / 255;
        this.base[m * 3 + 1] = wg / ws / 255;
        this.base[m * 3 + 2] = wb / ws / 255;
        this.has[m] = 1 - keep;
        this.hasIn[m] = 1 - keepIn;
        this.hasE[m] = 1 - keepE;
        this.bump[m] = bump;
        this.bumpB[m] = bumpB;
        this.gk[m] = pickGlyph(ringW, c, r);
      }
    }
    this.idx = Int32Array.from(idx);
    // The same grid as before (a mood or a tweak relaid it): its dust and
    // springs carry over, so nothing jumps.
    const same = this.dust && this.dust.length === n && prevCols === cols && prevRows === rows;
    if (!same) {
      this.dust = new Float32Array(n);
      this.dustC = new Int32Array(n);
      // The magnet's springs, per cell (offset and velocity, px).
      this.mx = new Float32Array(n);
      this.my = new Float32Array(n);
      this.mvx = new Float32Array(n);
      this.mvy = new Float32Array(n);
      this.dustAny = false;
      if (this.dropped) this.dropped = new Uint8Array(n);
    }
    // Last frame's lit cells, to catch the nearest from.
    this.litM = new Int32Array(n);
    this.litX = new Float32Array(n);
    this.litY = new Float32Array(n);
    this.litN = 0;
    this.mMoving = false;
    this.window = leanWindow(o.lean);
    this.frame(0);
  }

  frame(dt) {
    const o = this.o;
    const { ctx, cell, cols, idx, sd, ed, nx, ny, ang, base, has, dpr } = this;
    if (!ctx || !idx) return;
    this.t += dt * o.speed;
    this.fadeIn = Math.min(1, this.fadeIn + dt / 0.6);
    // Completed: the light goes out over about half a second; back, it
    // returns as it first came in.
    // Fall: the light stays up while the beam sheds its pixels, which is
    // how it goes out.
    const out = this.done && !this.shedding;
    const outTau = Math.max(0.01, (o.doneFade ?? 0.5) / 3.3);
    this.lightK += ((out ? 0 : 1) - this.lightK) * (1 - Math.exp(-dt / (out ? outTau : 0.22)));
    if (Math.abs(this.lightK - (out ? 0 : 1)) < 0.002) this.lightK = out ? 0 : 1;
    // Opacity on the pixels' canvas (and the halo's, below), not the layer,
    // so the halo still blends with the page.
    if (this.opacityNow !== o.opacity) {
      this.opacityNow = o.opacity;
      this.canvas.style.opacity = String(clamp01(o.opacity));
    }
    const t = this.t;
    const dark = o.theme === 'dark';
    const outer = o.region === 'outer';
    const pulse = o.type === 'pulse';
    const line = o.type === 'line';

    // The filter chain for this frame: the hue drift, brightness, saturation.
    let hue = 0;
    if (o.hueRange) {
      // The line keeps its hue close, as border-beam caps it (13°).
      const hr = line ? Math.min(o.hueRange, 13) : o.hueRange;
      // The pulse sways its hue a little either side over the period rather
      // than turning it full circle, so its blues and purples never turn
      // red and green: the colours change through the blobs' drift.
      hue = pulse ? PULSE_HUE_SWAY * Math.sin((TAU * t) / o.hueRange) : -hr + 2 * hr * ((1 - Math.cos((Math.PI * 2 * t) / 12)) / 2);
    }
    const M = mul3(saturateMatrix(o.saturation * (dark ? 1 : 1.15)), hueMatrix(hue)).map((v) => v * o.brightness * (dark ? 1 : 0.82));
    this.M = M;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.lw, this.lh);

    // Dust: every charge falls toward nothing.
    const n = this.dust.length;
    if (this.dustAny && dt > 0) {
      const k = o.dust > 0 ? Math.exp(-(dt * o.speed) / o.dust) : 0;
      const d = this.dust;
      let any = false;
      for (let i = 0; i < n; i++) {
        if (d[i] <= 0) continue;
        d[i] *= k;
        if (d[i] < 0.02) d[i] = 0;
        else any = true;
      }
      this.dustAny = any;
    }

    // The light's state this frame.
    const turn = (t / o.duration) % 1;
    // The line this frame: where its glow is, how wide and tall, how much it
    // shows, and the rays' clocks.
    let LX = 0, LW = 1, LH = 1, LR = 1, LE = 0, LS1 = 1, LS2 = 1;
    if (line) {
      const lx = stops(LINE_X, turn);
      LX = (o.direction === 'ccw' ? 1 - lx : lx) * this.vw;
      LW = stops(LINE_W, turn) * Math.max(0.1, o.arc);
      LE = stops(LINE_EDGE, turn);
      // The breath scales both heights; each has its own size besides.
      const breath = stops(LINE_H, ((t / (o.duration * 1.3)) % 1 + 1) % 1);
      LH = breath * Math.max(0.1, o.glowHeight);
      LR = breath * Math.max(0.1, o.rayHeight);
      LS1 = stops(LINE_SPIKE, ((t / (o.duration * 1.33)) % 1 + 1) % 1);
      LS2 = stops(LINE_SPIKE2, ((t / (o.duration * 1.7)) % 1 + 1) % 1);
    }
    const win = this.window;
    const P = pulse ? this.breath(t) : null;
    const pal = PALETTES[o.palette] || PALETTES.colorful;
    // Fallen: the pixels on screen became the falling ones; none light here
    // until resumed.
    const fade = this.fadeIn * this.fadeIn * (3 - 2 * this.fadeIn) * this.lightK * (this.fallen ? 0 : 1);
    // Shedding (beginShed): once a cell has let go (the plugin's letGo), the
    // first time the moving beam lights it its pixel drops off, handed to the
    // plugin, and the cell stays dark.
    const shed = this.shedding ? this.dropped : null;
    const shedP = shed ? [] : null;
    const letGo = shed ? this.letGo : null;

    const size = Math.max(1, cell * o.fill);
    const ghostSize = size * o.ghostSize;
    const dustSize = Math.max(0.8, size * o.dustSize);
    const round = o.shape === 'round';
    const LV = Math.max(2, Math.round(o.levels));
    const q = LV - 1;
    const edgeW = cell * Math.max(0.2, o.edgeWidth, o.track > 0 ? o.track - 0.75 : 0);
    // The track's band this frame: cells past it and past the lenses show
    // nothing; cells past it but within a lens show only the lens.
    const trackNow = o.track > 0 ? Math.max(o.track, o.edgeWidth + 0.75) * cell : 0;
    const lensNow = o.type === 'rotate' ? cell * Math.max(0.2, o.edgeWidth, trackNow ? o.track - 0.75 : 0) * LENS_DEPTH : 0;
    const bandNow = trackNow ? Math.max(trackNow, lensNow) : Infinity;
    const dIn = this.dIn;
    const falloff = Math.max(0.1, o.falloff);
    // Rotate: the beams, their direction, the window's and head's lengths.
    const beams = Math.max(1, Math.round(o.beams));
    const dir = o.direction === 'ccw' ? -1 : 1;
    const arc = Math.max(0.1, o.arc);
    const headLen = Math.max(0.1, o.headSize);
    const blobK = 2.3 / Math.max(0.2, o.blobSoftness);
    const blobLim = 1.6 * Math.sqrt(Math.max(0.2, o.blobSoftness));
    const blobLim2 = blobLim * blobLim;
    // Pulse: two highlights glide round through the glow, slowly and in
    // opposite directions, each breathing on its own clock; they whiten the
    // light they pass through, as the comet's head does.
    const hl = pulse && o.head > 0;
    const hp1 = (((t / (o.duration * 3.1)) % 1) + 1) % 1;
    const hp2 = (((0.42 - t / (o.duration * 4.7)) % 1) + 1) % 1;
    const hlW = 0.075 * headLen;
    const hlK = 1 / (2 * hlW * hlW);
    const hb1 = 0.8 + 0.2 * Math.sin(t * 1.3);
    const hb2 = 0.5 + 0.2 * Math.sin(t * 0.9 + 2);
    // Pulse: the blobs' own colours over the comet's smooth palette field.
    const blobTint = 0.35;
    const paths = new Map();
    const ghosts = new Map();
    const reach = o.depth;
    const halftone = o.style === 'halftone';
    // Mosaic: each blob's share of a cell's light picks its glyph.
    const mosaic = o.style === 'mosaic';
    const lobeW = new Float32Array(9);
    const LV3 = LV * LV * LV;
    const drift = o.dustDrift;
    const rgb = [0, 0, 0];
    const { x0, y0 } = this;
    const U = clamp01(o.unequal);
    // Uneven: how far the light dims between its travelling patches; on a
    // pulse that hides less, less, so the patches move rather than vanish.
    const patchDim = U * 0.8 * (pulse ? 0.6 + 0.4 * clamp01(o.hide) : 1);
    // More dust: dimmer light leaves it, and leaves more.
    const dustA = Math.max(0.2, o.dustAmount);
    const dustMinV = Math.max(0.08, DUST_MIN_V / dustA);
    const dustGain = 0.75 + 0.25 * dustA;

    // The magnet: the caught few, from last frame's lit pixels, then this
    // frame's list starts over.
    const mg = this.magnetBegin(dt, cell, x0, y0, cols, outer);
    // The quake this frame: how far its front has run out from the border
    // (outside from the border, inside from the light's depth in), how much
    // of it is left, and the tremor that starts it.
    const qA = reducedMotion?.matches ? 0 : Math.max(0, o.quake || 0);
    let qFront = 0, qLeft = 0, qW = 1, qShakeX = 0, qShakeY = 0;
    const qcx = this.pad + this.w / 2;
    const qcy = this.pad + this.h / 2;
    if (qA > 0) {
      const every = Math.max(0.5, o.quakeEvery);
      const tau = ((t % every) + every) % every;
      qW = Math.max(2, o.quakeWidth);
      qFront = (outer ? -qW : -o.depth - qW) + Math.max(5, o.quakeSpeed) * tau;
      qLeft = Math.exp(-tau / (every * 0.55));
      const tremor = Math.max(0, o.quakeShake || 0) * Math.exp(-tau / 0.22);
      qShakeX = tremor * Math.sin(tau * 71);
      qShakeY = tremor * Math.sin(tau * 53 + 1.3);
    }
    let moving = false;
    this.litN = 0;

    for (let j = 0; j < idx.length; j++) {
      const m = idx[j];
      if (dIn[m] > bandNow) continue;
      const outM = trackNow > 0 && dIn[m] > trackNow;
      if (mosaic) lobeW.fill(0);
      const c = m % cols;
      const r = (m / cols) | 0;
      const x = x0 + (c + 0.5) * cell;
      const y = y0 + (r + 0.5) * cell;
      // Where the pixel is drawn: home, or pulled off it by the magnet.
      // Every visited cell's spring runs, drawn or not, so a pixel that
      // lights mid-pull is already where its neighbours are.
      let px = x;
      let py = y;
      this.cox = 0;
      this.coy = 0;
      if (mg.live && this.magnetCell(mg, m, c, r, x, y)) {
        px += this.mox;
        py += this.moy;
        this.cox = this.mox;
        this.coy = this.moy;
        moving = true;
      }
      const s = sd[m];
      const depthIn = outer ? s : -s;
      // The quake at this cell: a short ripple riding out from the centre.
      let qEnv = 0;
      this.qx = 0;
      this.qy = 0;
      this.qEnv = 0;
      if (qA > 0) {
        const u = (s - qFront) / qW;
        qEnv = Math.abs(u) < 3 ? Math.exp(-u * u) * qLeft : 0;
        let rx = x - qcx;
        let ry = y - qcy;
        const rl = Math.hypot(rx, ry) || 1;
        rx /= rl;
        ry /= rl;
        const push = qA * qEnv * Math.sin(u * 2.4);
        // The dust rides the whole wave; the lit pixels only their share.
        this.qx = rx * push + qShakeX;
        this.qy = ry * push + qShakeY;
        this.qEnv = qEnv;
        const lit = clamp01(o.quakePixels || 0);
        px += rx * push * lit + qShakeX;
        py += ry * push * lit + qShakeY;
        qEnv *= lit;
      }
      // Uneven: slow patches travel round the border; where one is, the
      // light is brighter and reaches further, between them it thins.
      let pn = 1;
      let reachHere = reach;
      if (U > 0) {
        const a = ang[m] * Math.PI * 2;
        pn = 0.5 + 0.5 * Math.sin(a * 3 + t * 0.9) * Math.sin(a * 2 - t * 0.55 + 1.7);
        reachHere = reach * (1 - 0.5 * U + U * pn);
      }
      // How close the cell sits to the border: the stroke (the edge row) and
      // the wash (falling off over `depth`).
      const edge = clamp01(1 - ed[m] / edgeW);
      const wash1 = clamp01(1 - depthIn / reachHere);
      const wash0 = falloff === 1 ? wash1 : Math.pow(wash1, falloff);
      const wash = wash0 * wash0 * (outer ? 1 : wash0 * 0.6 + 0.4);

      let v = 0;
      let headV = 0;
      let deposit = 1;
      if (line) {
        // The line: measured from the glow's foot on the bottom edge.
        const ex = x - this.pad + this.off;
        const ey = y - this.pad + this.off;
        const lx = ex - LX;
        const ly = ey - this.vh;
        const m1 = ramp(LINE_MASK, Math.hypot(lx / (78 * LW), ly / (60 * LH)));
        const m2 = ramp(LINE_BLOOM_MASK, Math.hypot(lx / (84 * LW), ly / (110 * LH)));
        // The rays are revealed by the same mask, as tall as they are.
        const mr = ramp(LINE_BLOOM_MASK, Math.hypot(lx / (84 * LW), ly / (110 * LR)));
        if (m1 <= 0.001 && m2 <= 0.001 && mr <= 0.001 && o.ghost !== 'all') {
          this.dustOnly(m, c, r, x, y, s, dustSize, drift);
          continue;
        }
        // The colour blobs round the glow, and how much of the cell they cover.
        let keep = 1, wr = 0, wg = 0, wb = 0, ws = 0;
        for (let i = 0; i < LINE_BLOBS.length; i++) {
          const [ci, bw, bh, bx, by] = LINE_BLOBS[i];
          const d = Math.hypot((lx - bx) / (bw * LW), (ly - by) / (bh * LH));
          if (d >= 1) continue;
          const a = 1 - d;
          keep *= 1 - a;
          if (mosaic) lobeW[ci] += a;
          wr += pal[ci][0] * a;
          wg += pal[ci][1] * a;
          wb += pal[ci][2] * a;
          ws += a;
        }
        const cover = 1 - keep;
        // The bloom's rays, fixed across the element, lit where it passes.
        let rays = 0;
        if (mr > 0.001) {
          for (let i = 0; i < LINE_RAYS.length; i++) {
            const [fx, rw, rh, ci, clock] = LINE_RAYS[i];
            const k = clock === 1 ? LS1 : clock === 2 ? LS2 : clock === -1 ? 2 - LS1 : 2 - LS2;
            const hw = Math.max(cell * 0.6, rw * k);
            const d = Math.hypot((ex - fx * this.vw) / hw, (ly + 3) / (rh * LR));
            if (d >= 0.9) continue;
            const a = 1 - d / 0.9;
            rays = 1 - (1 - rays) * (1 - a);
            if (mosaic) lobeW[ci] += a;
            wr += pal[ci][0] * a;
            wg += pal[ci][1] * a;
            wb += pal[ci][2] * a;
            ws += a;
          }
        }
        // The white dot at its foot and the highlight over it: the head.
        const hs = Math.max(0.1, o.headSize);
        const dot = ramp(LINE_DOT, Math.hypot(lx / (21 * LS1 * hs), (ly - 1) / (15 * LS2 * hs)));
        const hi = ramp(LINE_HI, Math.hypot(lx / (24 * LW * hs), (ly - 2) / (28 * LH * hs))) * 0.38;
        const amb = ramp(LINE_AMB, Math.hypot(lx / (42 * LW), ly / (40 * LH)));
        headV = (Math.max(dot, hi) * o.head) * LE;
        // The edge and the wash are the blobs' colour, seen through the glow's
        // mask: where no blob reaches (the top edge), nothing shows.
        v = LE * (m1 * cover * (o.stroke * 1.2 * edge + o.wash * wash) + mr * o.bloom * 0.8 * rays + m2 * amb) + headV * Math.max(edge, 0.6);
        if (ws > 0) {
          rgb[0] = wr / ws / 255;
          rgb[1] = wg / ws / 255;
          rgb[2] = wb / ws / 255;
        } else {
          rgb[0] = base[m * 3];
          rgb[1] = base[m * 3 + 1];
          rgb[2] = base[m * 3 + 2];
        }
      } else if (!pulse) {
        // The travelling beam: md's conic window and its white head.
        const f0 = (((dir * ang[m] * beams - turn) % 1) + 1) % 1;
        // Longer or shorter: the window stretched about its head (at 0.66).
        const f = arc === 1 ? f0 : 0.66 + (f0 - 0.66) / arc;
        const fh = headLen === 1 ? f0 : 0.66 + (f0 - 0.66) / headLen;
        const mask = f < 0 || f > 1 ? 0 : stops(win, f);
        headV = fh < 0 || fh > 1 ? 0 : stops(HEAD, fh) * o.head;
        // Unlit: only its dust, unless the whole grid shows.
        if (mask <= 0.001 && headV <= 0.001 && o.ghost !== 'all') {
          this.dustOnly(m, c, r, x, y, s, dustSize, drift);
          continue;
        }
        // The edge and the glow where md's blobs are; the head runs through.
        // The edge's thickness follows the blob over it: deep and bright at
        // its centre, thinning to a hairline and out between blobs, and
        // fading softly inward rather than ending in a hard row.
        // Each blob a lens: as deep as it reaches in, brightest at its core,
        // dark between lenses but for a faint hairline.
        const bB = this.bumpB[m];
        const eT = Math.max(cell * 0.9, edgeW * (0.05 + (LENS_DEPTH - 0.05) * this.bump[m]));
        const eu = clamp01(1 - ed[m] / eT);
        const eShape = eu * eu * (3 - 2 * eu);
        const core = 0.12 * this.hasE[m] + bB * bB * 1.9;
        // The inner glow too: each lens reaches in as far as its blob, so
        // the glow swells and thins along the border, dark between lenses.
        const lr = reachHere * (0.15 + 0.85 * this.bump[m]);
        const lw1 = clamp01(1 - depthIn / lr);
        const lw0 = falloff === 1 ? lw1 : Math.pow(lw1, falloff);
        const lensWash = lw0 * lw0 * (outer ? 1 : lw0 * 0.6 + 0.4);
        const glow = 0.12 * this.hasIn[m] + bB * 1.9;
        v = mask * (o.stroke * eShape * core + o.wash * lensWash * glow) + headV * Math.max(edge, lensWash * 0.85);
        rgb[0] = base[m * 3];
        rgb[1] = base[m * 3 + 1];
        rgb[2] = base[m * 3 + 2];
        // Dust is left by the bright front, not the fading tail.
        deposit = clamp01((f - 0.5) / 0.2);
      } else {
        // The breathing pulse: its blobs, where they have drifted, as big as
        // they have grown, as lit as their quadrant is.
        let ex = x - this.pad + this.off;
        let ey = y - this.pad + this.off;
        // Between the element and a moved border, the light is the border's
        // own: read where the cell's normal meets it, so a squeezed or
        // drifting blob never opens a gap.
        if (outer ? s < 0 : s > 0) {
          ex -= nx[m] * s;
          ey -= ny[m] * s;
        }
        let keep = 1, wr = 0, wg = 0, wb = 0, ws = 0;
        const L = P.layers;
        for (let i = 0; i < L.length; i += 7) {
          const rx = L[i + 2];
          const ry = L[i + 3];
          // A blurred ellipse: full at its centre, soft well past its rim,
          // as the CSS blobs read under their blur.
          const u = (ex - L[i]) / rx;
          if (u > blobLim || u < -blobLim) continue;
          const vv = (ey - L[i + 1]) / ry;
          if (vv > blobLim || vv < -blobLim) continue;
          const dd = u * u + vv * vv;
          if (dd >= blobLim2) continue;
          const a = Math.exp(-blobK * dd) * L[i + 4];
          keep *= 1 - a;
          const ci = L[i + 5];
          if (mosaic) lobeW[ci] += a;
          wr += pal[ci][0] * a;
          wg += pal[ci][1] * a;
          wb += pal[ci][2] * a;
          ws += a;
        }
        let lit = 1 - keep;
        // Outside, the light fades away from the border; inside, the same.
        lit *= outer ? clamp01(1 - Math.max(0, s) / reachHere) ** (1.25 * falloff) : wash0 ** 1.3;
        v = Math.max(lit * o.wash, edge * lit * o.stroke * 1.6);
        if (hl && lit > 0.02) {
          let d1 = Math.abs(ang[m] - hp1);
          let d2 = Math.abs(ang[m] - hp2);
          d1 = Math.min(d1, 1 - d1);
          d2 = Math.min(d2, 1 - d2);
          const g = Math.exp(-hlK * d1 * d1) * hb1 + Math.exp(-hlK * d2 * d2) * hb2;
          // Only where the glow is: the highlight lives in the blobs' light.
          headV = g * o.head * Math.min(1, lit * 1.8);
          v += headV * Math.max(edge, 0.7) * 0.8;
        }
        // The colour: the comet's smooth field, tinted by the blobs nearby.
        const tb = ws > 0 ? blobTint * Math.min(1, ws * 2) : 0;
        const tw = tb / Math.max(1e-6, ws) / 255;
        rgb[0] = base[m * 3] * (1 - tb) + wr * tw;
        rgb[1] = base[m * 3 + 1] * (1 - tb) + wg * tw;
        rgb[2] = base[m * 3 + 2] * (1 - tb) + wb * tw;
      }
      if (U > 0) {
        // Uneven: dim between the patches, and more contrast throughout,
        // so the light gathers in a few places instead of an even ring.
        v *= 1 - patchDim * (1 - pn) * (1 - pn);
        v = Math.min(1, Math.pow(v, 1 + 0.6 * U) * (1 + 0.5 * U));
      }
      v = clamp01(v * fade * o.strength * (1 + 0.35 * qEnv));

      // Lifted, so the soft edges still read as scattered pixels (voice's curve).
      const vv = v <= 0.004 ? 0 : Math.min(1, Math.pow(v, 0.65) * 1.15);
      const th = BAYER[(r & 3) * 4 + (c & 3)];
      // Density: how readily the dither lights a pixel for this much light.
      const vOn = vv * o.density;
      // Mosaic: every cell with light draws, its glyph sized by the light.
      let on = mosaic ? vv >= MOSAIC_MIN : halftone ? vOn > 0.05 : vOn >= th * 0.92 + 0.03;
      // Every cell the light is on leaves dust, lit pixel or not.
      let leave = o.dust > 0 && vv >= dustMinV && deposit > 0;
      let drop = false;
      if (shed && letGo(c, r, x - this.pad, y - this.pad)) {
        leave = false;
        if (on && !shed[m]) {
          shed[m] = 1;
          drop = true;
        } else on = false;
      }
      let ghost = false;
      if (!on) {
        // Dust shows where the light has gone, in place of the faint grid.
        const dusted = this.dustDraw(m, c, r, x, y, s, dustSize, drift, vv);
        ghost = !mosaic && !dusted && !outM && !(o.ghost === 'off' || (o.ghost === 'near' && vv < 0.06));
        if (!ghost && !leave) continue;
      }
      // The colour through the filter chain, whitened at the head and where
      // the light is strongest, each channel cut to a few levels on the same
      // threshold so the steps dither instead of banding.
      const r0 = rgb[0], g0 = rgb[1], b0 = rgb[2];
      let R0 = clamp01(M[0] * r0 + M[1] * g0 + M[2] * b0);
      let G0 = clamp01(M[3] * r0 + M[4] * g0 + M[5] * b0);
      let B0 = clamp01(M[6] * r0 + M[7] * g0 + M[8] * b0);
      const lift = Math.min(1.6, o.whiten * Math.max(Math.max(0, vv - 0.7) / 0.3, Math.min(1, headV * 1.1) * edge * 0.9, headV * 0.55));
      const ch3 = dark
        ? (u) => Math.min(q, Math.floor((u + (1 - u) * lift * 0.6) * q + th))
        : (u) => Math.min(q, Math.floor(u * (1 - lift * 0.45) * q + th));
      const kr = ch3(R0), kg = ch3(G0), kb = ch3(B0);
      // Mosaic: the glyph, from the blobs lighting the cell (rotate's are
      // fixed per cell).
      const gk = !mosaic ? 0 : pulse || line ? pickGlyph(lobeW, c, r) : this.gk[m];
      const key = (kr * LV + kg) * LV + kb + gk * LV3;
      if (drop) {
        // Dropping off: the plugin draws it from here on, starting this frame.
        shedP.push(px, py, size, key);
      } else if (on || ghost) {
        const into = on ? paths : ghosts;
        let p = into.get(key);
        if (!p) into.set(key, (p = new Path2D()));
        const sz = on
          ? mosaic
            ? MOSAIC_SIZES[Math.min(5, Math.floor(((vOn - MOSAIC_MIN) / (1 - MOSAIC_MIN)) * 6.6))] * cell * Math.min(1.25, o.fill / 0.77)
            : halftone ? size * Math.min(1.15, 0.25 + Math.sqrt(Math.min(1, vOn)) * 0.95) : size
          : ghostSize;
        if (mosaic && on) glyph(p, gk, px, py, sz);
        else if (round) {
          p.moveTo(px + sz / 2, py);
          p.arc(px, py, sz / 2, 0, TAU);
        } else p.rect(px - sz / 2, py - sz / 2, sz, sz);
        if (on) this.pushLit(m, x, y);
      }
      if (leave) {
        const dv = Math.min(1, vv * deposit * dustGain);
        if (dv > this.dust[m]) {
          this.dust[m] = dv;
          this.dustC[m] = (Math.round((kr / q) * 255) << 16) | (Math.round((kg / q) * 255) << 8) | Math.round((kb / q) * 255);
          this.dustAny = true;
        }
      }
    }

    this.mMoving = moving;

    const style = (key) => {
      const b = key % LV;
      const g = Math.floor(key / LV) % LV;
      const rr = Math.floor(key / (LV * LV)) % LV;
      const k = (u) => Math.round((u / q) * 255);
      return `rgb(${k(rr)},${k(g)},${k(b)})`;
    };
    ctx.globalAlpha = Math.min(1, (dark ? o.ghostAlpha : o.ghostAlpha * 0.8) * (o.ghost === 'all' ? 1.25 : 1));
    ghosts.forEach((p, key) => {
      ctx.fillStyle = style(key);
      ctx.fill(p);
    });
    ctx.globalAlpha = 1;
    paths.forEach((p, key) => {
      ctx.fillStyle = style(key);
      ctx.fill(p, mosaic && GLYPH_EVENODD[Math.floor(key / LV3)] ? 'evenodd' : 'nonzero');
    });

    // The halo: the picture, small, for the stylesheet to blur.
    const hc = this.haloCtx;
    const gw = this.haloCanvas.width;
    const gh = this.haloCanvas.height;
    hc.clearRect(0, 0, gw, gh);
    this.haloCanvas.style.opacity = String(Math.min(1, o.halo) * Math.min(1, o.strength) * clamp01(o.opacity) * (dark ? 1 : 0.55) * this.lightK);
    if (o.halo > 0) {
      hc.imageSmoothingEnabled = true;
      hc.imageSmoothingQuality = 'high';
      hc.drawImage(this.canvas, 0, 0, gw, gh);
      if (o.halo > 1) {
        hc.globalAlpha = o.halo - 1;
        hc.globalCompositeOperation = 'lighter';
        hc.drawImage(this.canvas, 0, 0, gw, gh);
        hc.globalCompositeOperation = 'source-over';
        hc.globalAlpha = 1;
      }
    }
    // Shedding: this frame's dropped pixels and specks go to the plugin, as
    // [x, y, size, "r,g,b"] and [x, y, size, "r,g,b", alpha] in the
    // element's border box.
    if (shed && (shedP.length || this.shedD.length)) {
      const pad = this.pad || 0;
      const px = [];
      for (let i = 0; i < shedP.length; i += 4) px.push(shedP[i] - pad, shedP[i + 1] - pad, shedP[i + 2], style(shedP[i + 3]).slice(4, -1));
      const sp = [];
      const D = this.shedD;
      for (let i = 0; i < D.length; i += 5) {
        const rgb = D[i + 3];
        sp.push(D[i] - pad, D[i + 1] - pad, D[i + 2], `${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255}`, D[i + 4]);
      }
      this.shedD = [];
      this.success?.drop?.(px, sp);
    }
    this.success?.frame?.(dt);
  }

  /** Completed: the light fades out over doneFade, or the success plugin
   *  plays its moment (not with reduced motion: then it only fades). */
  complete() {
    if (this.done) return;
    this.done = true;
    if (!reducedMotion?.matches) this.success?.start?.();
  }

  /** Holds the picture where it is (the clock, the dust, the springs). */
  pause() {
    this.paused = true;
  }

  play() {
    this.paused = false;
  }

  /** Back to work: the light fades in again. */
  resume() {
    this.done = false;
    this.endShed(false);
    this.fallen = false;
    this.success?.resume?.();
  }

  /** A success plugin (Libraries Pro): a function given this beam and the
   *  beam's type, returning { start, frame, drop, resume, destroy }, all
   *  optional. Null takes it off. */
  setSuccess(plugin, info) {
    this.success?.destroy?.();
    // With the beam's colours, so the plugin's specks can wear them.
    this.success = plugin ? plugin(this, { ...(info || {}), ring: RING, palettes: PALETTES }) : null;
  }

  /** Starts shedding: the beam keeps moving, and each cell, once letGo(c, r,
   *  x, y) says it has let go (x, y in the element's border box), drops its
   *  pixel or dust speck the first time it is lit, to the plugin's drop(). */
  beginShed(letGo) {
    if (!this.dust) return;
    this.shedding = true;
    this.letGo = letGo;
    this.dropped = new Uint8Array(this.dust.length);
    this.shedD = [];
  }

  /** Stops shedding; out (the default) leaves the beam dark until resumed. */
  endShed(out = true) {
    this.shedding = false;
    this.letGo = null;
    this.dropped = null;
    this.shedD = null;
    if (out) {
      this.fallen = true;
      this.dust?.fill(0);
      this.dustAny = false;
    }
  }

  /** Before a frame: pick the caught few (last frame's lit pixels whose
   *  homes are nearest the pointer, within reach) and split the frame's
   *  time into fixed small steps, so the springs act alike at any rate. */
  magnetBegin(dt, cell, x0, y0, cols, outer) {
    const o = this.o;
    const magnet = reducedMotion?.matches ? 0 : clamp01(o.magnet);
    const caught = this.caught;
    caught.clear();
    let px = NaN;
    let py = NaN;
    if (magnet > 0 && this.pointer) {
      px = this.pointer.x;
      py = this.pointer.y;
      if (outer) {
        // Over the element (or its gap), the pull stops at the first ring
        // clear of it, on the side nearest the pointer.
        const hw = this.w / 2;
        const hh = this.h / 2;
        const cx = this.pad + hw;
        const cy = this.pad + hh;
        const dx = px - cx;
        const dy = py - cy;
        const margin = Math.max(0, o.gap || 0) + cell;
        if (Math.abs(dx) < hw + margin && Math.abs(dy) < hh + margin) {
          if (hw + margin - Math.abs(dx) < hh + margin - Math.abs(dy)) px = cx + (dx < 0 ? -1 : 1) * (hw + margin);
          else py = cy + (dy < 0 ? -1 : 1) * (hh + margin);
        }
      }
      // Stronger reaches further, as well as catching more.
      const reach = MAGNET_REACH * Math.max(0.1, o.magnetReach) * (0.55 + 0.45 * magnet);
      const want = Math.max(1, Math.round(MAGNET_COUNT * magnet));
      const near = [];
      // Lit pixels and dust specks alike, each from where it was drawn.
      for (let i = 0; i < this.litN; i++) {
        const d = Math.hypot(px - this.litX[i], py - this.litY[i]);
        if (d > reach) continue;
        if (near.length < want) {
          near.push([d, i]);
          near.sort((a, b) => a[0] - b[0]);
        } else if (d < near[want - 1][0]) {
          near[want - 1] = [d, i];
          near.sort((a, b) => a[0] - b[0]);
        }
      }
      for (let k = 0; k < near.length; k++) {
        const [d, i] = near[k];
        // Nearer and higher-ranked go further; only near the edge of reach
        // does the pull fade.
        const e = d / reach;
        caught.set(this.litM[i], k);
        this.cPull[k] = (1 - e * e) * (1 - (0.35 * k) / Math.max(1, near.length));
        this.cBx[k] = this.litX[i];
        this.cBy[k] = this.litY[i];
      }
    }
    const step = Math.min(0.05, dt);
    const steps = step > 0 ? Math.max(1, Math.ceil(step / (1 / 120))) : 0;
    return { px, py, steps, h: steps ? step / steps : 0, live: caught.size > 0 || this.mMoving };
  }

  /** Notes a drawn pixel or speck (its cell and its place before any pull)
   *  for next frame's magnet to catch from. */
  pushLit(m, x, y) {
    const i = this.litN++;
    this.litM[i] = m;
    this.litX[i] = x;
    this.litY[i] = y;
  }

  /** One cell's spring for this frame; its offset from home lands in
   *  this.mox / this.moy. False when the cell is at rest at home. */
  magnetCell(mg, m, c, r, x, y) {
    const { mx, my, mvx, mvy } = this;
    let ox = mx[m];
    let oy = my[m];
    let vx = mvx[m];
    let vy = mvy[m];
    const slot = this.caught.get(m);
    const pull = slot === undefined ? 0 : this.cPull[slot];
    if (pull <= 0.001 && ox === 0 && oy === 0 && vx === 0 && vy === 0) return false;
    if (mg.steps) {
      const tx = pull > 0 ? (mg.px - this.cBx[slot]) * MAGNET_PULL * pull : 0;
      const ty = pull > 0 ? (mg.py - this.cBy[slot]) * MAGNET_PULL * pull : 0;
      const mass = 0.8 + 0.4 * hash(c, r);
      const k = MAGNET_K / mass;
      const damp = MAGNET_DAMP / mass;
      const h = mg.h;
      for (let i = 0; i < mg.steps; i++) {
        vx += ((tx - ox) * k - vx * damp) * h;
        vy += ((ty - oy) * k - vy * damp) * h;
        ox += vx * h;
        oy += vy * h;
      }
      // At rest again: back to zero, so the cell stops costing anything.
      if (pull <= 0.001 && Math.abs(ox) + Math.abs(oy) < 0.02 && Math.abs(vx) + Math.abs(vy) < 0.05) ox = oy = vx = vy = 0;
      mx[m] = ox;
      my[m] = oy;
      mvx[m] = vx;
      mvy[m] = vy;
    }
    this.mox = ox;
    this.moy = oy;
    return ox !== 0 || oy !== 0 || pull > 0.001;
  }

  /** The pulse's blobs this frame, flattened: x, y, rx, ry, alpha, colour, _. */
  breath(t) {
    const o = this.o;
    const dark = o.theme === 'dark';
    const dur = o.duration / 2.3;
    // pulseParams(): dark and light tunings.
    const U = clamp01(o.unequal);
    // Uneven: bigger swings in size and drift, quadrants that dip nearly dark.
    const sp = Math.min(0.9, (dark ? 0.28 : 0.36) * (1 + 0.7 * U) * o.swing);
    const dr = (dark ? 14 : 19) * (1 + 0.5 * U) * o.wander;
    const op0 = dark ? 0.46 : 0.3;
    // Hide: how deep the quadrants and the blobs dip as they breathe out.
    const hide = clamp01(o.hide);
    const op = (op0 + (0.92 - op0) * U) * hide;
    const gh = dark ? 0.16 : 0.58;
    const bs = (dark ? 2.3 : 3.7) * dur;
    const ss = (dark ? 6.4 : 4.6) * dur;
    const ghs = (dark ? 2.4 : 3.8) * dur;
    const pp = (period, delay = 0) => (1 - Math.cos((Math.PI * 2 * (t - delay)) / period)) / 2;
    const osc = (a, b, period, delay) => a + (b - a) * pp(period, delay);
    const bw = [0, osc(1 - sp, 1 + sp * 1.1, ss * 0.9), osc(1 + sp, 1 - sp * 0.85, ss * 1.1), osc(1 - sp * 0.6, 1 + sp * 1.15, ss * 0.98)];
    const bh = [0, osc(1 + sp * 0.9, 1 - sp * 0.85, ss * 1.26), osc(1 - sp * 0.8, 1 + sp * 1.05, ss * 0.81), osc(1 + sp * 0.75, 1 - sp, ss * 1.4)];
    const bx = [0, osc(-dr, dr * 0.9, bs * 1.6), osc(dr * 0.8, -dr * 0.9, bs * 1.88), osc(-dr * 0.6, dr, bs * 1.45)];
    const by = [0, osc(dr * 0.55, -dr * 0.7, bs * 1.6), osc(-dr, dr * 0.65, bs * 1.88), osc(-dr * 0.85, dr * 0.45, bs * 1.45)];
    // Hiding less, the blobs still grow but never shrink away to a line.
    const floor = 1 - 0.9 * hide;
    for (let g = 1; g < 4; g++) {
      bw[g] = Math.max(floor, bw[g]);
      bh[g] = Math.max(floor, bh[g]);
    }
    const bgh = osc(1 - gh, 1 + gh, ghs);
    const qop = [osc(1 - op, 1, bs), osc(1 - op, 1, bs * 1.32, bs * 0.28), osc(1 - op, 1, bs * 0.84, bs * 0.55), osc(1 - op, 1, bs * 1.58, bs * 0.83)];

    const w = this.vw;
    const h = this.vh;
    const sx = Math.max(0.35, Math.min(4, w / 350)) * o.spread;
    const sy = Math.max(0.35, Math.min(4, h / 140)) * o.spread;
    const L = [];
    let k = 0;
    const outer = o.region === 'outer';
    const stay = 0.3 + 0.7 * hide;
    const push = (ci, g, qd, bwpx, bhpx, x, y, alpha) => {
      // Uneven: each blob also fades in and out on a clock of its own, so
      // the glow gathers in a few places at a time; the lit ones burn hotter.
      let amp = 1;
      if (U > 0) {
        const f1 = (k * 0.618034) % 1;
        const f2 = (k * 0.381966 + 0.27) % 1;
        amp = (1 - U * 0.92 * hide * pp(bs * (1.2 + 1.1 * f1), bs * 3 * f2)) * (1 + 0.35 * U * hide);
      }
      k++;
      // Outside, the less the glow hides, the more its blobs keep to the
      // border: they drift along it, not away from the element.
      const along = x > 0.05 && x < 0.95;
      const kx = outer && !along ? stay : 1;
      const ky = outer && along ? stay : 1;
      L.push(x * w + bx[g] * kx, y * h + by[g] * ky, Math.max(1, bwpx * bw[g] * sx), Math.max(1, bhpx * bh[g] * bgh * sy), alpha * qop[qd] * amp, ci, 0);
    };
    if (o.region === 'outer') {
      for (const [ci, g, qd, bw0, bh0, x, y] of OUTER_CORE) push(ci, g, qd, bw0, bh0, x, y, 0.95);
      // The wide bloom evens the ring out: less of it when uneven.
      for (const [ci, g, qd, bw0, bh0, x, y] of OUTER_BLOOM) push(ci, g, qd, bw0, bh0, x, y, 0.45 * (1 - 0.6 * U) * o.bloom);
    } else {
      RING.forEach(([x, y], i) => {
        const [g, qd] = RING_MAP[i];
        push(i, g, qd, INNER_SIZES[i][0], INNER_SIZES[i][1], x, y, 0.9);
      });
    }
    return { layers: L };
  }

  /** A cell the light is not on: just its dust, if any. */
  dustOnly(m, c, r, x, y, s, size, drift) {
    if (this.dust[m] > 0) this.dustDraw(m, c, r, x, y, s, size, drift);
  }

  /** Draws the cell's speck if its charge is over its threshold and the
   *  light there has fallen away from it (`vv`, the light now); true if
   *  drawn. A drifting speck hops a cell at a time along the border's normal
   *  as it fades. */
  dustDraw(m, c, r, x, y, s, size, drift, vv = 0) {
    const d = this.dust[m];
    if (!(d > 0)) return false;
    // Dust is what the light leaves behind: none while it still shines there.
    if (vv > d * 0.75) return false;
    // More dust: lower thresholds, so more of the cells show a speck.
    const amount = Math.max(0.2, this.o.dustAmount);
    const th = (0.22 + 0.78 * hash(c + 17, r + 31)) / (0.6 + 0.4 * amount);
    if (d < th) return false;
    // A passing quake lights the speck a little.
    const a = Math.min(1, Math.min(1, (d - th) * 5) * Math.min(1, 0.85 + 0.07 * amount) * (1 + 0.5 * (this.qEnv || 0)));
    const rgb = this.dustC[m];
    let px = x;
    let py = y;
    if (drift) {
      const cell = this.cell;
      // Each speck drifts its own way: a little more or less, a little askew.
      const k = drift * (1 - d) * (0.6 + 0.8 * hash(c + 5, r + 9));
      const sc = this.o.dustScatter;
      // Along the border's normal, or out from the centre, or between.
      const rad = clamp01(this.o.dustRadial || 0);
      let dx = this.nx[m];
      let dy = this.ny[m];
      if (rad > 0) {
        const ox = x - this.pad - this.w / 2;
        const oy = y - this.pad - this.h / 2;
        const ol = Math.hypot(ox, oy) || 1;
        dx = dx * (1 - rad) + (ox / ol) * rad;
        dy = dy * (1 - rad) + (oy / ol) * rad;
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl;
        dy /= dl;
      }
      const tx = dx * k + (hash(c, r + 3) - 0.5) * Math.abs(k) * sc;
      const ty = dy * k + (hash(c + 3, r) - 0.5) * Math.abs(k) * sc;
      px += Math.round(tx / cell) * cell;
      py += Math.round(ty / cell) * cell;
      // Inner dust stays inside; outer dust never falls onto the element.
      const outer = this.o.region === 'outer';
      const ex = px - this.pad - this.w / 2;
      const ey = py - this.pad - this.h / 2;
      // Measured against the element's rounded shape, with room for the
      // speck itself.
      const R = this.R;
      const qx = Math.abs(ex) - (this.w / 2 - R);
      const qy = Math.abs(ey) - (this.h / 2 - R);
      const esd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R;
      const gap = Math.max(0, this.o.gap || 0);
      if (outer ? esd < size * 0.6 + gap : esd > -gap) return false;
    }
    // The magnet catches dust too: noted where it drifted to, drawn where
    // the pull has taken it.
    this.pushLit(m, px, py);
    px += (this.cox || 0) + (this.qx || 0);
    py += (this.coy || 0) + (this.qy || 0);
    const ctx = this.ctx;
    if (this.shedding && this.letGo(c, r, x - this.pad, y - this.pad)) {
      if (!this.dropped[m]) {
        this.dropped[m] = 1;
        this.shedD.push(px, py, size, rgb, a);
      }
      this.dust[m] = 0;
      return true;
    }
    ctx.fillStyle = `rgba(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255},${a.toFixed(3)})`;
    if (this.o.shape === 'round') {
      ctx.beginPath();
      ctx.arc(px, py, size / 2, 0, TAU);
      ctx.fill();
    } else ctx.fillRect(px - size / 2, py - size / 2, size, size);
    return true;
  }
}

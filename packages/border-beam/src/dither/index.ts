import { beamDither, DEFAULTS, LAYOUT_KEYS } from './engine';
import { DITHER_PRESETS, type DitherMood, type DitherOptions } from './presets';
import type { BorderBeamColorVariant, BorderBeamSize, BorderBeamSuccess } from '../types';

/** What a dither beam is drawn from: its type and the props that carry over from the glow. */
export interface DitherConfig {
  size: BorderBeamSize;
  theme: 'dark' | 'light';
  colorVariant: BorderBeamColorVariant;
  /** The beam's strength prop, 0..1: the whole effect's opacity. */
  strength: number;
  /** Seconds per turn, sweep or breath; the type's tuned value when omitted. */
  duration?: number;
  /** Done: the light goes out (or the success plugin plays its moment). */
  done?: boolean;
  /** A success plugin from Libraries Pro, playing the done moment. */
  success?: BorderBeamSuccess | null;
}

/** How far each mood's look is in, 0..1 each (calm is the rest). */
export interface MoodWeights {
  confused: number;
  frustrated: number;
}

interface Instance {
  o: DitherOptions;
  set(options: DitherOptions): void;
  setSuccess(plugin: BorderBeamSuccess | null, info: { size: BorderBeamSize }): void;
  complete(): void;
  resume(): void;
  destroy(): void;
}

const MOODS: DitherMood[] = ['calm', 'confused', 'frustrated'];
/** A mood switch eases in over about a second and a half (the time constant,
 *  s), every number gliding, the light's reach too; the model's reading
 *  eases on its own. */
const EASE_S = 0.4;

/** Each mood's look for a config: the type's tuned look, with the beam's own props over it. */
function looksFor(c: DitherConfig): Record<DitherMood, DitherOptions> {
  const preset = DITHER_PRESETS[c.size] ?? DITHER_PRESETS.md;
  const own = (o: DitherOptions): DitherOptions => {
    const out: DitherOptions = { ...o, theme: c.theme, palette: c.colorVariant };
    out.opacity = (typeof o.opacity === 'number' ? o.opacity : 1) * Math.max(0, Math.min(1, c.strength));
    if (c.duration != null) out.duration = c.duration;
    return out;
  };
  // Every look is whole (the engine's defaults under it), so the moods ease
  // between two values for every option.
  const calm = { ...(DEFAULTS as DitherOptions), ...preset.calm };
  return {
    calm: own(calm),
    confused: own({ ...calm, ...preset.moods.confused }),
    frustrated: own({ ...calm, ...preset.moods.frustrated }),
  };
}

/** The look between calm and the moods, by how far each is in. What can't ease
 *  (type, region, pixel size and the like) switches half-way. */
function mix(looks: Record<DitherMood, DitherOptions>, w: MoodWeights): DitherOptions {
  let wc = w.confused;
  let wf = w.frustrated;
  const sum = wc + wf;
  if (sum > 1) {
    wc /= sum;
    wf /= sum;
  }
  const { calm, confused, frustrated } = looks;
  const keys = new Set([...Object.keys(calm), ...Object.keys(confused), ...Object.keys(frustrated)]);
  const out: DitherOptions = {};
  keys.forEach((k) => {
    const a = calm[k];
    const b = confused[k] ?? a;
    const c = frustrated[k] ?? a;
    if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number' && !LAYOUT_KEYS.includes(k)) {
      out[k] = a + (b - a) * wc + (c - a) * wf;
    } else {
      out[k] = wf >= 0.5 ? c : wc >= 0.5 ? b : a;
    }
  });
  // The grid is laid out for the furthest any look reaches, so the reach
  // eases between moods without laying it out again.
  for (const k of ['depth', 'edgeWidth', 'track']) {
    out[`${k}Max`] = Math.max(Number(calm[k]) || 0, Number(confused[k]) || 0, Number(frustrated[k]) || 0);
  }
  return out;
}

/**
 * A dither beam on an element: the engine, and the easing between its moods.
 * `setMood` takes where each mood should be; the look eases there.
 */
export function createDither(host: HTMLElement, config: DitherConfig, mood: MoodWeights = { confused: 0, frustrated: 0 }) {
  let looks = looksFor(config);
  const w: MoodWeights = { ...mood };
  let target: MoodWeights = { ...mood };
  let applied = mix(looks, w);
  const inst = beamDither(host, applied) as unknown as Instance;
  let raf = 0;
  let last = 0;
  let success = config.success ?? null;
  inst.setSuccess(success, { size: config.size });
  let done = !!config.done;
  if (done) inst.complete();

  const apply = () => {
    const next = mix(looks, w);
    const patch: DitherOptions = {};
    let any = false;
    for (const k of Object.keys(next)) {
      if (next[k] !== applied[k]) {
        patch[k] = next[k];
        any = true;
      }
    }
    applied = next;
    if (any) inst.set(patch);
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const k = 1 - Math.exp(-dt / EASE_S);
    let moving = false;
    for (const m of ['confused', 'frustrated'] as const) {
      const d = target[m] - w[m];
      if (Math.abs(d) > 0.002) {
        w[m] += d * k;
        moving = true;
      } else w[m] = target[m];
    }
    apply();
    if (moving) raf = requestAnimationFrame(tick);
    else last = 0;
  };

  return {
    /** New props: rebuilds the looks and applies them. */
    update(next: DitherConfig) {
      const sizeChanged = next.size !== config.size;
      config = next;
      looks = looksFor(config);
      apply();
      if ((next.success ?? null) !== success || sizeChanged) {
        success = next.success ?? null;
        inst.setSuccess(success, { size: config.size });
      }
      if (!!next.done !== done) {
        done = !!next.done;
        if (done) inst.complete();
        else inst.resume();
      }
    },
    /** Where each mood's look should be; eases there. */
    setMood(next: MoodWeights) {
      target = { ...next };
      if (!raf) raf = requestAnimationFrame(tick);
    },
    destroy() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      inst.destroy();
    },
  };
}

export type DitherController = ReturnType<typeof createDither>;
export { MOODS };

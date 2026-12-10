/* Pressure — how hard the wave's source was pressed, ported from
   DistortionWavesKit's WavePressure.swift.

   Phones have not measured force since the iPhone XS, so a press is read from
   what touch screens do report: how big the touch got (a finger pressed
   harder flattens), how long it was down, and force where the hardware has it
   (3D Touch, a stylus), which then counts most. Each is weighed against this
   person's own usual press, learnt press by press: a big thumb is not a hard
   press, and a usual press is 0.5, the style as tuned.

   React Native passes the touch's size to JavaScript only in its W3C pointer
   events (`width`), which an app turns on natively; without them the press is
   read from its length, and force where there is any.

   The anticipation follows the press live. It starts as the finger comes
   down and plays slower the harder the press reads so far: a quick light tap
   has it over at once, a long firm press draws it out. From the launch on the
   wave plays at its own pace, with the pressure the press had then. All of it
   is worked out from the run's start with only what had been seen of the
   press at each moment, so a frame never changes what an earlier one showed. */

import { defineAnimation, type AnimationObject, type SharedValue } from "react-native-reanimated";
import type { WaveStyle } from "./model";

// ─── This person's usual press ───

export interface PressCalibration {
  radiusMean: number;
  radiusSpread: number;
  radiusPresses: number;
  lengthMean: number;
  lengthSpread: number;
  lengthPresses: number;
}

/** A fingertip tap reports about 26pt; a usual one is down about 0.11 s. */
export const TYPICAL_RADIUS = 26;
export const TYPICAL_LENGTH = 0.11;

export function freshCalibration(): PressCalibration {
  return {
    radiusMean: Math.log(TYPICAL_RADIUS),
    radiusSpread: 0.28,
    radiusPresses: 0,
    lengthMean: Math.log(TYPICAL_LENGTH),
    lengthSpread: 0.55,
    lengthPresses: 0,
  };
}

/** Shared by every wave in the app, for as long as it runs. */
let usual = freshCalibration();

export function usualPress(): PressCalibration {
  return { ...usual };
}

/** Forgets what this person's usual press is like. */
export function forgetUsualPress(): void {
  usual = freshCalibration();
}

/** An exponentially weighted mean and spread: the first presses move it
    most, and it keeps following, slowly, after that. */
function update(mean: number, spread: number, count: number, x: number, lo: number, hi: number): [number, number, number] {
  const n = count + 1;
  const a = Math.max(1 / (n + 2), 0.08);
  const d = x - mean;
  const variance = (1 - a) * (spread * spread + a * d * d);
  return [mean + a * d, Math.min(Math.max(Math.sqrt(variance), lo), hi), n];
}

export function learnPress(calibration: PressCalibration, radius: number, length: number): PressCalibration {
  if (!(length > 0.02 && length < 0.8)) return calibration;
  const c = { ...calibration };
  [c.lengthMean, c.lengthSpread, c.lengthPresses] = update(c.lengthMean, c.lengthSpread, c.lengthPresses, Math.log(length), 0.3, 0.8);
  if (radius > 1) [c.radiusMean, c.radiusSpread, c.radiusPresses] = update(c.radiusMean, c.radiusSpread, c.radiusPresses, Math.log(radius), 0.16, 0.45);
  return c;
}

/** Learns from a press that has ended as a tap. */
export function learnUsualPress(radius: number, length: number): void {
  usual = learnPress(usual, radius, length);
}

// ─── How hard ───

/** A press, as the worklets read it: times are seconds from the run's start,
    `end` is -1 while the finger is down. Sample radii are pt, 0 where the
    screen does not say; forces 0–1, -1 where the hardware does not measure. */
export interface PressTrack {
  down: number;
  end: number;
  t: number[];
  r: number[];
  f: number[];
}

/** A run following a press: or, with `fixed` 0–1, a pressure the app read itself. */
export interface PressRun {
  track: PressTrack | null;
  fixed: number;
  cal: PressCalibration;
  /** The style's anticipation: the wave's own clock spends this long on it. */
  anticipation: number;
  response: number;
  timing: number;
}

const SHORTEST = 0.016;
const STEP = 1 / 240;
/** How quickly the read pressure follows the press, s: the touch's size comes
    in steps, and the pull must not jump with them. */
const SMOOTHING = 0.06;

/** A distance from the usual press, in spreads, as 0–1 with 0.5 usual. */
function squash(z: number): number {
  "worklet";
  return 0.5 + 0.5 * Math.tanh(0.9 * z);
}

export function combinePress(radius: number, force: number, length: number, c: PressCalibration): number {
  "worklet";
  const long = squash((Math.log(Math.max(length, SHORTEST)) - c.lengthMean) / c.lengthSpread);
  const big = radius > 1 ? squash((Math.log(radius) - c.radiusMean) / c.radiusSpread) : -1;
  // A light touch is about a tenth of the most force, a firm one half.
  const firm = force >= 0 ? 1 - Math.exp(-4 * force) : -1;
  if (firm >= 0 && big >= 0) return 0.45 * firm + 0.35 * big + 0.2 * long;
  if (firm >= 0) return 0.65 * firm + 0.35 * long;
  if (big >= 0) return 0.6 * big + 0.4 * long;
  return long;
}

/** How hard the press was by `s`, from what had been seen of it then. */
export function pressValue(track: PressTrack, cal: PressCalibration, s: number): number {
  "worklet";
  const upTo = Math.max(s, track.down);
  let radius = 0;
  let force = -1;
  for (let i = 0; i < track.t.length; i++) {
    if (track.t[i] > upTo) continue;
    radius = Math.max(radius, track.r[i]);
    force = Math.max(force, track.f[i]);
  }
  const end = track.end >= 0 ? Math.min(s, track.end) : s;
  return combinePress(radius, force, end - track.down, cal);
}

/** The anticipation's pace at pressure `p`: 1 as tuned, less when firm. */
function pace(p: number, response: number, timing: number): number {
  "worklet";
  const x = Math.min(Math.max((p - 0.5) * 2, -1), 1) * response;
  return Math.pow(Math.max(timing, 1), -x);
}

/** Walks the anticipation from the run's start until `wall` seconds or the
    wave's own `limit` time, whichever comes first: [time, wall, pressure]. */
function walk(run: PressRun, wall: number, limit: number): [number, number, number] {
  "worklet";
  const a = run.anticipation;
  if (run.fixed >= 0 || !run.track) {
    const p = run.fixed >= 0 ? run.fixed : 0.5;
    const rate = pace(p, run.response, run.timing);
    const time = Math.min(wall * rate, a, limit);
    return [time, time / rate, p];
  }
  const track = run.track;
  const cal = run.cal;
  // Forward through the samples once, keeping the peaks seen so far.
  let index = 0;
  let radius = 0;
  let force = -1;
  // A plain closure in the worklet, not a worklet of its own: it moves the
  // peaks and the index above.
  const read = (s: number) => {
    const upTo = Math.max(s, track.down);
    while (index < track.t.length && track.t[index] <= upTo) {
      radius = Math.max(radius, track.r[index]);
      force = Math.max(force, track.f[index]);
      index++;
    }
    const end = track.end >= 0 ? Math.min(s, track.end) : s;
    return combinePress(radius, force, end - track.down, cal);
  };
  let smoothed = read(0);
  if (a <= 0.001) return [a, 0, smoothed];
  const keep = Math.exp(-STEP / SMOOTHING);
  let time = 0;
  let s = 0;
  while (time < limit && s < wall) {
    const h = Math.min(STEP, wall - s);
    const p = read(s);
    smoothed = p + (smoothed - p) * (h === STEP ? keep : Math.exp(-h / SMOOTHING));
    const rate = pace(smoothed, run.response, run.timing);
    const next = time + h * rate;
    if (next >= a || next >= limit) {
      const to = Math.min(a, limit);
      return [to, s + (to - time) / rate, smoothed];
    }
    time = next;
    s += h;
  }
  return [time, s, smoothed];
}

/** The wave's own time, and the pressure it shows, `wall` seconds into the run. */
export function pressTime(run: PressRun, wall: number): { time: number; pressure: number; launched: boolean } {
  "worklet";
  const w = walk(run, wall, Infinity);
  if (w[0] >= run.anticipation) return { time: run.anticipation + Math.max(wall - w[1], 0), pressure: w[2], launched: true };
  return { time: w[0], pressure: w[2], launched: false };
}

/** The pressure the wave shows at its own `time`: live through the
    anticipation, held from the launch on. */
export function pressAt(run: PressRun, time: number): number {
  "worklet";
  return walk(run, Infinity, Math.min(time, run.anticipation))[2];
}

/** The style as a press of `pressure` plays it, 0.5 as tuned: deeper and
    stronger when firmer, shallower and subtler when lighter. Opacities stop
    at full. (DistortionWaveStyle.pressed) */
export function pressedStyle(st: WaveStyle, pressure: number): WaveStyle {
  "worklet";
  const x = Math.min(Math.max((pressure - 0.5) * 2, -1), 1) * st.pressureResponse;
  if (x === 0) return st;
  const depth = Math.pow(Math.max(st.pressureDepth, 1), x);
  const power = Math.pow(Math.max(st.pressureStrength, 1), x);
  return {
    ...st,
    pull: st.pull * depth,
    inhale: st.inhale * depth,
    gatherGlow: Math.min(st.gatherGlow * depth, 2),
    gatherDots: Math.min(st.gatherDots * depth, 1),
    amplitude: st.amplitude * power,
    swell: st.swell * power,
    aberration: Math.min(st.aberration * power, 1),
    strength: Math.min(st.strength * power, 1),
    rimStrength: Math.min(st.rimStrength * power, 1),
  };
}

// ─── The run, played on its press's timeline ───

interface PressAnimation extends AnimationObject<number> {
  current: number;
  startTime: number;
}

/** Animates a progress from 0 to 1 over a run that follows `run`: the
    anticipation at the press's pace, the rest at the wave's own. `total` is
    the style's whole duration on the wave's own clock. */
export function withPress(run: SharedValue<PressRun | null>, total: number, callback?: (finished?: boolean) => void): number {
  "worklet";
  return defineAnimation<PressAnimation>(1 as never, () => {
    "worklet";
    const onFrame = (animation: PressAnimation, now: number): boolean => {
      const r = run.value;
      const wall = Math.max(now - animation.startTime, 0) / 1000;
      const time = r ? pressTime(r, wall).time : wall;
      if (time >= total) {
        animation.current = 1;
        return true;
      }
      animation.current = Math.max(time / total, 0);
      return false;
    };
    const onStart = (animation: PressAnimation, _value: number, now: number) => {
      animation.startTime = now;
      animation.current = 0;
    };
    // Holding the target until it starts, as Reanimated's own animations do:
    // an animation whose `current` is the value already there is skipped.
    return { onFrame, onStart, current: 1, startTime: 0, callback } as PressAnimation;
  }) as unknown as number;
}

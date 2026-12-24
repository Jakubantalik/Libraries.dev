/* Distortion waves for React Native.

   The views stay the views: a clear Skia canvas lies over them and owns only
   the pixels the wave changes. Where it bends, splits or blurs them it draws
   from a picture of the view, taken as the wave starts; the colour, the rim
   and the dots are laid over whatever is there. Everywhere else what shows is
   the live view, still sharp and still animating. Live layers (<WaveLive>)
   are drawn by the canvas itself, every frame, bent with the rest.

   With two views the first is live until the front leaves the source and the
   second from then on: the canvas carries the first ahead of the front and
   the second in behind it, and hands over to the live view as the wave dies
   down. Without a second view the wave passes over the first and leaves it
   as it was.

   Every frame is worked out on the UI thread from one progress number, in a
   worklet: nothing crosses to JavaScript while the wave plays.

   With `pressure` on, the wave answers how hard it was sent: the touches on
   it are read as they come (see pressure.ts), and a firmer press gathers
   longer and deeper and sends a stronger wave, a lighter one is quick and
   subtle. */

import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PixelRatio, StyleSheet, useColorScheme, View, type LayoutChangeEvent, type StyleProp, type ViewProps, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  runOnUI,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Canvas, ClipOp, makeImageFromView, Picture, Skia, type SkImage, type SkPicture } from "@shopify/react-native-skia";

import {
  defaultStyle,
  duration,
  hexToRgb,
  lightSinglePalette,
  lightStyle,
  makeParticles,
  oklab,
  PALETTES,
  particleSpots,
  PARTICLE_STRIDE,
  rimLumps,
  singlePalette,
  smooth,
  waveFront,
  type Palette,
  type PaletteName,
  type Point,
  type Rect,
  type WaveStyle,
  type WaveType,
} from "./model";
import { learnUsualPress, pressAt, pressedStyle, usualPress, withPress, type PressRun, type PressTrack } from "./pressure";
import { UNIFORM_FLOATS, WAVE_EFFECT } from "./shader";
import { buildScreen, NEAR, reblurScreen, type Screen } from "./screens";
import { liveSet, SideContext, WaveContext, type LiveRect, type LiveRegistry, type LiveSide, type ViewInstance } from "./live";

export type { ViewInstance } from "./live";

/** Where the wave starts: a view, or a rectangle in the wave's own points. */
export type SourceLike = React.RefObject<ViewInstance | null> | Rect | null | undefined;

/** A palette by name, one colour as `#RRGGBB`, or the colours themselves. */
export type PaletteLike = PaletteName | Palette | (string & {});

/** Any of the wave's numbers, over the defaults for its type. */
export type WaveStyleInput = Partial<Omit<WaveStyle, "type" | "palette">>;

export interface PlayOptions {
  source?: SourceLike;
  focus?: Point | null;
  /** How hard the wave was sent, 0–1 (0.5 usual), over the touches read. */
  pressure?: number;
}

export interface DistortionWaveHandle {
  /** Runs the wave forwards, from the start. */
  play(options?: PlayOptions): void;
  /** Collapses it back into its source. */
  reverse(options?: PlayOptions): void;
  /** Straight back to the first view, with no wave. */
  reset(): void;
  /** Pictures the views now. With `recapture` off, the next wave uses these. */
  prepare(): Promise<void>;
}

export interface DistortionWaveProps extends Omit<ViewProps, "children"> {
  /** The view that shows first. */
  children?: React.ReactNode;
  /** The view the wave leaves behind. Without one the wave passes over
      `children` and leaves them as they were. */
  revealedContent?: React.ReactNode;
  /** Stays above the wave, unbent and uncoloured, over both views. */
  overlay?: React.ReactNode;
  /** Which view shows. Changing it runs the wave. Leave it out to drive the
      wave with the handle. */
  revealed?: boolean;
  /** The shape of the front. Default "vertical". */
  type?: WaveType;
  /** Where the wave starts. Read when a wave leaves from rest. */
  source?: SourceLike;
  /** The point the front leans toward, in the wave's points. Default: the
      last touch, when it landed on the source. */
  focus?: Point | null;
  /** The colours. Default: the type's own. */
  palette?: PaletteLike;
  /** The surface the wave is drawn on. "auto" (default) follows the app's
      colour scheme (`useColorScheme`): a light scheme is a light surface,
      read as each wave leaves from rest, so a theme switch shows from the
      next wave. On a light surface the colour is
      40% fainter, the lens's blur lighter, the palettes deeper and the edge
      line and particles near-black (see `lightStyle`). */
  appearance?: "auto" | "light" | "dark";
  /** How the colour is drawn: "glow" (default), soft light; or "dither",
      voice-glow's dither — the same colour on a grid of small square pixels,
      on or off by an ordered dither, cut to a few levels, over a soft halo.
      The sparks become single white pixels on the grid. The lens is the same. */
  look?: "glow" | "dither";
  /** The dither's pixel size, as a multiplier of voice-glow's 3.2pt pitch.
      Default 1, the voice's own on a phone. */
  pixelSize?: number;
  /** The dither's halo, a blurred glow of its own colours over the pixels,
      0–1. Default 0.6, the voice's on a phone. */
  pixelGlow?: number;
  /** Seconds the dust the edges leave as their colour is wiped away takes to
      fall to a third — the trail's length, as voice-glow's processing dust.
      0 turns it off. Default 1.5, the voice's on a phone. */
  pixelDust?: number;
  /** Numbers to change, over the type's defaults. */
  waveStyle?: WaveStyleInput;
  /** Points of the view per point of the wave. 1 (default) keeps every length
      as tuned for a phone screen; less fits the wave to a small card. */
  scale?: number;
  /** The radius the edge colour follows, pt. Default: the style's
      `borderRadius`, else the type's own. */
  cornerRadius?: number;
  /** Holds the wave at this point of its run, 0–1, instead of playing. */
  scrub?: number | null;
  /** Whether the views stay live under the wave wherever it leaves them
      alone. `false` has the canvas draw the whole area while the wave is out.
      Default true. */
  live?: boolean;
  /** Pictures the views again as each wave starts. A picture holds the UI
      thread for a frame or two; turn this off when the views have not changed
      since the last `prepare()` (or since mounting) to start without that
      pause. Default true. */
  recapture?: boolean;
  /** Pictures the views once after mounting, which also builds the shader, so
      the first wave starts without a stall. Default true. */
  prewarm?: boolean;
  /** "system" (default) follows the reduce-motion setting and crossfades. */
  reducedMotion?: "system" | "always" | "never";
  /** Whether the wave answers how hard it was sent: a firmer press gathers
      longer and deeper and sends a stronger wave, a lighter one is quicker and
      subtler, as the style's `pressure…` values say. `true` reads the touch
      on the wave that sent it, as it comes down, from its length, its size
      (with React Native's W3C pointer events on) and its force (where the
      hardware has it), against this person's usual press. A number, 0–1 with
      0.5 usual, is a pressure the app read itself. Default false. */
  pressure?: boolean | number;
  /** Called as the front leaves the source, for a wave sent from rest, with
      how hard it was sent, 0–1 (0.5 without pressure). With pressure the
      moment moves with the press: time what follows the launch from here. */
  onLaunch?: (pressure: number) => void;
  /** Called when a wave ends, with the view now showing. Not called for a
      wave that was turned around before it got there. */
  onFinish?: (revealed: boolean) => void;
  style?: StyleProp<ViewStyle>;
}

/** How long the wave eases its lens in when the pictures arrive after it
    has started, s. */
const GAIN_IN = 0.1;
/** How long either side of the launch the canvas draws the whole area, s:
    the live view underneath switches there, and the canvas may show that a
    frame before or after the view does. */
const HANDOVER = 0.06;
/** How long a touch counts as the one that started the wave, ms. */
const PRESS_WINDOW = 2000;
/** How long after a press ends a wave still follows it, s: a sheet may
    process for a while before its wave. */
const PRESSURE_WINDOW = 5;

/** A press on the wave, on the JavaScript clock, s. */
interface PressRecord {
  down: number;
  end: number;
  t: number[];
  r: number[];
  f: number[];
  /** Taken by a wave already. */
  used: boolean;
  /** The touch's own timestamp as it came down, ms; 0 if none came. */
  native0: number;
}

const clock = () => performance.now() / 1000;
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/** A press as the worklets read it, from a run's start. */
function trackOf(rec: PressRecord, start: number): PressTrack {
  return {
    down: rec.down - start,
    end: rec.end < 0 ? -1 : rec.end - start,
    t: rec.t.map((x) => x - start),
    r: rec.r.slice(),
    f: rec.f.slice(),
  };
}

/** The dither's grid in whole device pixels, as voice-glow's: a 3.2pt pitch,
    pixels a gap of a fifth of it smaller, and the faint unlit ones at 0.42 of
    a pixel. Each square has the cell's parity so it sits centred and crisp. */
function pixelGrid(pd: number, size: number) {
  const cell = Math.max(2, Math.round(3.2 * Math.max(size, 0.3) * pd));
  const parity = cell % 2;
  const matching = (x: number) => {
    let n = Math.round(x);
    if (n % 2 !== parity) n += x > n ? 1 : -1;
    return Math.max(parity === 1 ? 1 : 2, n);
  };
  const lit = Math.min(cell, matching(cell - Math.max(0.6 * pd, cell * 0.22)));
  const ghost = Math.min(lit, matching(lit * 0.42));
  const dust = Math.min(lit, matching(lit * 0.8));
  return { cell, lit, ghost, dust };
}

const HEX_PALETTES = new Map<string, Palette>();

/** A named palette is the dark one here; `lightStyle` swaps it for its light
    version. One colour is made for the surface: on a light one with no pale
    tint ahead of the front. */
function paletteOf(given: PaletteLike | undefined, fallback: Palette, light = false): Palette {
  if (!given) return fallback;
  if (typeof given !== "string") return given;
  if (given in PALETTES) return PALETTES[given as PaletteName];
  if (!/^#?[0-9a-f]{6}$/i.test(given)) return fallback;
  const key = given.replace("#", "").toLowerCase() + (light ? "|light" : "");
  let p = HEX_PALETTES.get(key);
  if (!p) {
    const c = hexToRgb(key.slice(0, 6));
    p = light ? lightSinglePalette(c) : singlePalette(c);
    HEX_PALETTES.set(key, p);
  }
  return p;
}

/** The uniforms that change only with the palette. */
function paletteUniforms(s: WaveStyle) {
  const colors = Math.min(s.palette.colors.length, 9);
  const pal: number[] = [];
  for (let i = 0; i < 9; i++) pal.push(...oklab(s.palette.colors[Math.min(i, colors - 1)]));
  return { pal, palCount: Math.max(colors, 1), ahead: oklab(s.palette.ahead), behind: oklab(s.palette.behind) };
}

type ElementLike = { getBoundingClientRect?: () => { x: number; y: number; width: number; height: number } };

/** A view's frame in the window, synchronously (the New Architecture's DOM API). */
function frameOf(view: unknown): { x: number; y: number; w: number; h: number } | null {
  const el = view as ElementLike | null;
  if (el && typeof el.getBoundingClientRect === "function") {
    const r = el.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return { x: r.x, y: r.y, w: r.width, h: r.height };
  }
  return null;
}

const isRef = (s: SourceLike): s is React.RefObject<ViewInstance | null> => !!s && typeof s === "object" && "current" in s;

export const DistortionWave = forwardRef<DistortionWaveHandle, DistortionWaveProps>(function DistortionWave(props, ref) {
  const {
    children,
    revealedContent,
    overlay,
    revealed,
    type = "vertical",
    source,
    focus,
    palette,
    appearance = "auto",
    look = "glow",
    pixelSize = 1,
    pixelGlow = 0.6,
    pixelDust = 1.5,
    waveStyle,
    scale = 1,
    cornerRadius,
    scrub = null,
    live = true,
    recapture = true,
    prewarm = true,
    reducedMotion = "system",
    pressure = false,
    onLaunch,
    onFinish,
    style,
    onLayout,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
    onPointerDown,
    onPointerMove,
    ...rest
  } = props;

  const two = revealedContent != null;
  const progress = useSharedValue(revealed ? 1 : 0);
  const systemReduced = useReducedMotion();
  const plain = reducedMotion === "always" || (reducedMotion === "system" && systemReduced);
  const k = scale > 0 ? scale : 1;
  const pd = PixelRatio.get();

  const flat = StyleSheet.flatten(style) ?? {};
  const radiusFromStyle = typeof flat.borderRadius === "number" ? flat.borderRadius : undefined;
  const round = radiusFromStyle != null && flat.borderCurve !== "continuous";
  // The colour scheme "auto" follows, read when a wave leaves from rest and
  // held until it ends, as the web package and the Swift port read theirs: a
  // switch mid-wave waits for the next one rather than recolour it in flight.
  const scheme = useColorScheme();
  const schemeRef = useRef(scheme);
  schemeRef.current = scheme;
  const [heldScheme, setHeldScheme] = useState(scheme);
  const light = appearance === "auto" ? heldScheme === "light" : appearance === "light";

  // ─── The style, resolved ───
  const waveKey = JSON.stringify(waveStyle ?? null);
  const paletteKey = typeof palette === "string" ? palette : JSON.stringify(palette ?? null);
  const resolved = useMemo(() => {
    const s = defaultStyle(type);
    if (waveStyle) {
      const into = s as unknown as Record<string, number>;
      for (const key in waveStyle) {
        const v = (waveStyle as Record<string, unknown>)[key];
        if (typeof v === "number" && isFinite(v)) into[key] = v;
      }
    }
    s.palette = paletteOf(palette, s.palette, light);
    const corner = cornerRadius ?? radiusFromStyle;
    if (corner != null) s.cornerRadius = corner / k;
    // Hairline and dots grow with the square root of the scale: twice the
    // card wants a firmer line, not one twice as thick.
    const thin = Math.sqrt(k);
    s.hairlineWidth /= thin;
    s.particleSize /= thin;
    // The light surface's look goes over everything else, the app's numbers
    // included, so a style tuned on one surface keeps its proportions on the
    // other. Its blur is what the screens' far copy is made at.
    return light ? lightStyle(s) : s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, waveKey, paletteKey, cornerRadius, radiusFromStyle, k, light]);

  const styleSV = useSharedValue(resolved);
  const paletteSV = useSharedValue(paletteUniforms(resolved));
  const dotsSV = useSharedValue(makeParticles(resolved));
  useEffect(() => {
    styleSV.value = resolved;
    paletteSV.value = paletteUniforms(resolved);
    dotsSV.value = makeParticles(resolved);
  }, [resolved, styleSV, paletteSV, dotsSV]);

  // ─── Geometry ───
  const rootRef = useRef<ViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const revealedRef = useRef<ViewInstance>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const sizeSV = useSharedValue({ w: 1, h: 1 });
  const srcSV = useSharedValue<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const focusSV = useSharedValue<Point | null>(null);
  const flagsSV = useSharedValue({ same: !two, round, live, plain, light });
  useEffect(() => {
    flagsSV.value = { same: !two, round, live, plain, light };
  }, [two, round, live, plain, light, flagsSV]);
  const pixelSV = useSharedValue({ on: look === "dither", halo: pixelGlow, trail: pixelDust, ...pixelGrid(pd, pixelSize) });
  useEffect(() => {
    pixelSV.value = { on: look === "dither", halo: pixelGlow, trail: pixelDust, ...pixelGrid(pd, pixelSize) };
  }, [look, pixelGlow, pixelDust, pixelSize, pd, pixelSV]);

  // ─── Live layers ───
  const liveRefs = useRef(new Map<string, { side: LiveSide; ref: React.RefObject<ViewInstance | null> }>());
  const liveRects = useSharedValue<LiveRect[]>([]);
  const livePictures = useSharedValue<Record<string, SkPicture>>({});
  const measureLive = useCallback(() => {
    const root = frameOf(rootRef.current);
    if (!root) return;
    const rects: LiveRect[] = [];
    liveRefs.current.forEach((entry, id) => {
      const f = frameOf(entry.ref.current);
      if (f) rects.push({ id, side: entry.side, x: f.x - root.x, y: f.y - root.y, w: f.w, h: f.h });
    });
    liveRects.value = rects;
  }, [liveRects]);
  const pendingMeasure = useRef(0);
  const relayout = useCallback(() => {
    cancelAnimationFrame(pendingMeasure.current);
    pendingMeasure.current = requestAnimationFrame(measureLive);
  }, [measureLive]);
  const registry = useMemo<LiveRegistry>(
    () => ({
      register: (id, side, r) => {
        liveRefs.current.set(id, { side, ref: r });
        relayout();
      },
      unregister: (id) => {
        liveRefs.current.delete(id);
        relayout();
        runOnUI(() => {
          "worklet";
          const next: Record<string, SkPicture> = {};
          const was = livePictures.value;
          for (const key in was) if (key !== id) next[key] = was[key];
          livePictures.value = next;
        })();
      },
      relayout,
      pictures: livePictures,
    }),
    [relayout, livePictures],
  );

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setSize((was) => (was && was.w === width && was.h === height ? was : { w: width, h: height }));
      sizeSV.value = { w: width, h: height };
      relayout();
      onLayout?.(e);
    },
    [onLayout, sizeSV, relayout],
  );

  // ─── The pictures ───
  const contentScreen = useSharedValue<Screen | null>(null);
  const revealedScreen = useSharedValue<Screen | null>(null);
  /** 1 once the pictures the running wave needs are in. */
  const fresh = useSharedValue(0);
  /** The wave's time when they came in, s; -1 if they were in before it started. */
  const readyAt = useSharedValue(-1);
  /** Draws one frame nobody sees, to have the shader built before the first wave. */
  const warming = useSharedValue(0);
  const captureRun = useRef(0);
  const scrubbing = useRef(scrub != null);
  scrubbing.current = scrub != null;
  const endWarm = useCallback(() => {
    setTimeout(() => {
      warming.value = 0;
    }, 150);
  }, [warming]);

  /** Pictures what shows of the two views; `forRun` marks them as the running wave's. */
  const capture = useCallback(
    async (forRun: boolean, warm = false) => {
      const which = ++captureRun.current;
      const takeContent = true;
      const takeRevealed = two;
      const [content, shown] = await Promise.all([
        takeContent ? makeImageFromView(contentRef as unknown as React.RefObject<number>).catch(() => null) : Promise.resolve(null),
        takeRevealed ? makeImageFromView(revealedRef as unknown as React.RefObject<number>).catch(() => null) : Promise.resolve(null),
      ]);
      // A later picture is on its way: this one is out of date.
      if (which !== captureRun.current) return;
      const box = sizeSV.value;
      const blur = styleSV.value.blur;
      const vw = box.w / k;
      const vh = box.h / k;
      const held = scrubbing.current;
      runOnUI((c: SkImage | null, r: SkImage | null) => {
        "worklet";
        if (c) contentScreen.value = buildScreen(c, vw, vh, blur);
        if (r) revealedScreen.value = buildScreen(r, vw, vh, blur);
        if (warm) {
          warming.value = 1;
          runOnJS(endWarm)();
        } else if (forRun && contentScreen.value) {
          // Mid-run, the lens eases in from here; held at a point, it is there at once.
          readyAt.value = !held && progress.value > 0 && progress.value < 1 ? progress.value * duration(styleSV.value) : -1;
          fresh.value = 1;
        }
      })(content, shown);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [two, k, endWarm],
  );

  // The far blurred copy follows the style's blur radius.
  useEffect(() => {
    const box = sizeSV.value;
    const vw = box.w / k;
    const vh = box.h / k;
    const blur = resolved.blur;
    runOnUI(() => {
      "worklet";
      if (contentScreen.value) contentScreen.value = reblurScreen(contentScreen.value, vw, vh, blur);
      if (revealedScreen.value) revealedScreen.value = reblurScreen(revealedScreen.value, vw, vh, blur);
    })();
  }, [resolved.blur, k, sizeSV, contentScreen, revealedScreen]);

  // ─── The run ───
  const run = useRef(0);
  const atRest = useRef(true);
  const [restSide, setRestSide] = useState<"content" | "revealed" | null>(revealed ? "revealed" : "content");
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  useEffect(() => {
    if (atRest.current) setHeldScheme(scheme);
  }, [scheme]);

  // ─── Pressure ───
  const pressRec = useRef<PressRecord | null>(null);
  /** The press the running wave follows, and where its run started. */
  const pressRun = useRef<{ rec: PressRecord; start: number; which: number; base: Omit<PressRun, "track" | "fixed"> } | null>(null);
  const pressSV = useSharedValue<PressRun | null>(null);
  /** The run whose launch is still to be told, 0 for none. */
  const launchArmed = useSharedValue(0);
  const onLaunchRef = useRef(onLaunch);
  onLaunchRef.current = onLaunch;

  /** Hands the running wave what has been seen of its press so far. */
  const pushPress = useCallback(() => {
    const pr = pressRun.current;
    if (!pr || pr.which !== run.current) return;
    pressSV.value = { ...pr.base, fixed: -1, track: trackOf(pr.rec, pr.start) };
  }, [pressSV]);

  /** A sample's time: the touch's own clock where it has one, which is exact
      about the press's length, else when it reached us. */
  const timeOf = (rec: PressRecord, nativeTs: number | undefined) =>
    rec.native0 > 0 && typeof nativeTs === "number" && nativeTs > 0 ? rec.down + (nativeTs - rec.native0) / 1000 : clock();

  const pressSample = useCallback(
    (radius: number, force: number, nativeTs?: number) => {
      const now = clock();
      let rec = pressRec.current;
      if (!rec || rec.end >= 0) {
        rec = { down: now, end: -1, t: [], r: [], f: [], used: false, native0: 0 };
        pressRec.current = rec;
      }
      if (!rec.native0 && typeof nativeTs === "number" && nativeTs > 0) rec.native0 = nativeTs;
      rec.t.push(Math.max(timeOf(rec, nativeTs), rec.down));
      rec.r.push(radius);
      rec.f.push(force);
      pushPress();
    },
    [pushPress],
  );

  const pressEnd = useCallback(
    (cancelled: boolean, nativeTs?: number) => {
      const rec = pressRec.current;
      if (!rec || rec.end >= 0) return;
      rec.end = Math.max(timeOf(rec, nativeTs), rec.down);
      pushPress();
      // A press the system took, or one held, says nothing about a tap.
      if (!cancelled) learnUsualPress(Math.max(0, ...rec.r), rec.end - rec.down);
    },
    [pushPress],
  );

  type TouchEvent = Parameters<NonNullable<ViewProps["onTouchStart"]>>[0];
  type PointerEvent = Parameters<NonNullable<ViewProps["onPointerDown"]>>[0];
  // 0 where the hardware does not measure force.
  const forceOf = (e: TouchEvent) => {
    const f = (e.nativeEvent as { force?: number }).force;
    return typeof f === "number" && f > 0 ? Math.min(f, 1) : -1;
  };

  const handleTouchStart = useCallback(
    (e: TouchEvent) => {
      touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() };
      if (pressure === true) pressSample(0, forceOf(e), e.nativeEvent.timestamp);
      onTouchStart?.(e);
    },
    [onTouchStart, pressure, pressSample],
  );
  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      if (pressure === true && pressRec.current && pressRec.current.end < 0) pressSample(0, forceOf(e), e.nativeEvent.timestamp);
      onTouchMove?.(e);
    },
    [onTouchMove, pressure, pressSample],
  );
  const handleTouchEnd = useCallback(
    (e: TouchEvent) => {
      if (pressure === true && e.nativeEvent.touches.length === 0) pressEnd(false, e.nativeEvent.timestamp);
      onTouchEnd?.(e);
    },
    [onTouchEnd, pressure, pressEnd],
  );
  const handleTouchCancel = useCallback(
    (e: TouchEvent) => {
      if (pressure === true) pressEnd(true, e.nativeEvent.timestamp);
      onTouchCancel?.(e);
    },
    [onTouchCancel, pressure, pressEnd],
  );
  // W3C pointer events, where the app has them on, carry the touch's size.
  const handlePointer = useCallback(
    (e: PointerEvent) => {
      const ne = e.nativeEvent as { pointerType?: string; width?: number; pressure?: number };
      if (pressure === true && ne.pointerType === "touch" && typeof ne.width === "number" && ne.width > 2) {
        const force = typeof ne.pressure === "number" && ne.pressure > 0 && ne.pressure !== 0.5 ? ne.pressure : -1;
        if (!pressRec.current || pressRec.current.end < 0 || e.type === "pointerdown") pressSample(ne.width / 2, force);
      }
    },
    [pressure, pressSample],
  );
  const handlePointerDown = useCallback(
    (e: PointerEvent) => {
      handlePointer(e);
      onPointerDown?.(e);
    },
    [handlePointer, onPointerDown],
  );
  const handlePointerMove = useCallback(
    (e: PointerEvent) => {
      if (pressRec.current && pressRec.current.end < 0) handlePointer(e);
      onPointerMove?.(e);
    },
    [handlePointer, onPointerMove],
  );

  const fireLaunch = useCallback((which: number, p: number) => {
    if (which === run.current) onLaunchRef.current?.(p);
  }, []);

  /** Where the wave starts, and the touch it leans with, read as it leaves. */
  const aim = useCallback(
    (to: 0 | 1, options?: PlayOptions) => {
      const box = sizeSV.value;
      const root = frameOf(rootRef.current);
      const given = options?.source !== undefined ? options.source : source;
      const press = touch.current && Date.now() - touch.current.t < PRESS_WINDOW ? touch.current : null;
      const at = press && root ? { x: press.x - root.x, y: press.y - root.y } : null;
      let rect: Rect | null = null;
      if (isRef(given)) {
        const f = frameOf(given.current);
        if (f && root) rect = { x: f.x - root.x, y: f.y - root.y, w: f.w, h: f.h };
      } else if (given) {
        rect = { x: given.x * k, y: given.y * k, w: given.w * k, h: given.h * k };
      }
      // Coming back without a source of its own, the wave returns to where it left from.
      if (!rect && to === 0 && !atRest.current) return;
      if (!rect) {
        if (type === "center") {
          const c = at ?? { x: box.w / 2, y: box.h / 2 };
          rect = { x: c.x - 29 * k, y: c.y - 29 * k, w: 58 * k, h: 58 * k };
        } else if (type === "horizontal") {
          const len = Math.min(box.h * 0.5, 240 * k);
          rect = { x: -20 * k, y: (box.h - len) / 2, w: 40 * k, h: len };
        } else {
          const len = Math.min(box.w - 48 * k, 345 * k);
          rect = { x: (box.w - len) / 2, y: box.h - 82 * k, w: len, h: 58 * k };
        }
      }
      const asked = options && "focus" in options ? options.focus : focus;
      let lean: Point | null = null;
      if (asked != null) lean = { x: asked.x * k, y: asked.y * k };
      else if (asked === undefined && at && at.x >= rect.x - 8 && at.x <= rect.x + rect.w + 8 && at.y >= rect.y - 8 && at.y <= rect.y + rect.h + 8) lean = at;
      srcSV.value = { x: rect.x / k, y: rect.y / k, w: rect.w / k, h: rect.h / k };
      focusSV.value = lean ? { x: lean.x / k, y: lean.y / k } : null;
    },
    [source, focus, type, k, sizeSV, srcSV, focusSV],
  );

  const finished = useCallback(
    (which: number, to: 0 | 1) => {
      if (which !== run.current) return;
      atRest.current = true;
      setRestSide(to === 1 ? "revealed" : "content");
      setHeldScheme(schemeRef.current);
      onFinishRef.current?.(to === 1);
    },
    [two],
  );

  const start = useCallback(
    (to: 0 | 1, options?: PlayOptions, fromStart = false) => {
      // Already there: after reset(), say, with `revealed` following.
      if (!fromStart && atRest.current && progress.value === to) return;
      const which = ++run.current;
      const fromRest = atRest.current;
      aim(to, options);
      measureLive();
      atRest.current = false;
      setRestSide(null);
      const s = styleSV.value;
      const total = duration(s);

      // Any press since the last wave is this one's, going either way, so a
      // later wave never answers a stale one.
      const now = clock();
      const rec = pressRec.current;
      const unanswered = rec && !rec.used && rec.down <= now + 0.1 && (rec.end < 0 ? now : rec.end) >= now - PRESSURE_WINDOW ? rec : null;
      if (unanswered) unanswered.used = true;
      const sending = to === 1 && (fromStart || fromRest);
      // Kept here too: a shared value set from JavaScript reads back stale.
      let follow: PressRun | null = null;
      if (sending) {
        const asked = options?.pressure ?? (typeof pressure === "number" ? pressure : undefined);
        const base = { cal: usualPress(), anticipation: s.anticipation, response: clamp01(s.pressureResponse), timing: s.pressureTiming };
        pressRun.current = null;
        if (!plain && s.pressureResponse > 0) {
          if (asked != null && isFinite(asked)) follow = { ...base, track: null, fixed: clamp01(asked) };
          else if (pressure === true && unanswered) {
            pressRun.current = { rec: unanswered, start: now, which, base };
            follow = { ...base, fixed: -1, track: trackOf(unanswered, now) };
          }
        }
        pressSV.value = follow;
      }
      launchArmed.value = sending ? which : 0;
      if (fromStart) progress.value = to === 1 ? 0 : 1;
      if (!plain) {
        const have = contentScreen.value != null && (!two || revealedScreen.value != null);
        if (recapture || !have) {
          fresh.value = 0;
          readyAt.value = -1;
          capture(true);
        } else {
          readyAt.value = -1;
          fresh.value = 1;
        }
      }
      const done = (ok?: boolean) => {
        "worklet";
        if (ok) runOnJS(finished)(which, to);
      };
      if (plain) {
        progress.value = withTiming(to, { duration: 300, easing: Easing.linear }, done);
      } else if (to === 1 && follow) {
        // The anticipation at the press's pace, the rest at the wave's own.
        progress.value = withPress(pressSV, total, done);
      } else if (to === 1) {
        progress.value = withTiming(1, { duration: total * 1000, easing: Easing.linear }, done);
      } else {
        // On the wave's easing too, which is quick through the end of its
        // life, where little is on screen: the collapse answers the tap at once.
        const e = Easing.bezier(s.easeX1 ?? 0.22, s.easeY1 ?? 1, s.easeX2 ?? 0.36, s.easeY2 ?? 1);
        progress.value = withTiming(0, { duration: (total / s.returnSpeed) * 1000, easing: e }, done);
      }
    },
    [aim, measureLive, capture, finished, plain, recapture, two, progress, styleSV, fresh, readyAt, contentScreen, revealedScreen, pressure, pressSV, launchArmed],
  );

  // Tells the app as the front leaves the source.
  useAnimatedReaction(
    () => progress.value,
    (p, prev) => {
      const which = launchArmed.value;
      if (which === 0 || prev == null || p <= 0) return;
      const st = styleSV.value;
      const at = st.anticipation / duration(st);
      if (p < at || (prev >= at && at > 0)) return;
      launchArmed.value = 0;
      const r = pressSV.value;
      runOnJS(fireLaunch)(which, r ? pressAt(r, st.anticipation) : 0.5);
    },
  );

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (revealed === undefined || scrub != null) return;
    start(revealed ? 1 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed]);

  // Held at a point of the run: pictured once, then drawn there.
  useEffect(() => {
    if (scrub == null || !size) return;
    cancelAnimation(progress);
    pressSV.value = null;
    launchArmed.value = 0;
    aim(1);
    measureLive();
    progress.value = Math.min(Math.max(scrub, 0), 1);
    if (fresh.value === 1) return;
    // Not on the first layout: what the views hold may not have drawn yet.
    const t = setTimeout(() => capture(true), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrub, size]);
  useEffect(() => {
    if (scrub != null || !size) return;
    // Out of scrubbing: back to where `revealed` says.
    if (atRest.current) progress.value = revealed ? 1 : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrub]);

  // Warm up once the views have laid out and the app has settled.
  useEffect(() => {
    if (!prewarm || !size || plain) return;
    const t = setTimeout(() => {
      if (atRest.current && scrub == null) capture(false, true);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size == null, prewarm, plain]);

  useImperativeHandle(
    ref,
    () => ({
      play: (options) => start(1, options, true),
      reverse: (options) => start(0, options),
      reset: () => {
        run.current++;
        cancelAnimation(progress);
        launchArmed.value = 0;
        pressSV.value = null;
        progress.value = 0;
        atRest.current = true;
        setRestSide("content");
      },
      prepare: () => capture(false),
    }),
    [start, capture, progress, launchArmed, pressSV],
  );

  // ─── The frame ───
  const empty = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
    return recorder.finishRecordingAsPicture();
  }, []);
  const emptySV = useSharedValue<SkPicture>(empty);
  const clear = useMemo(() => Skia.Shader.MakeColor(Skia.Color("transparent")), []);
  const clearSV = useSharedValue(clear);
  // Reused every frame. A recording copies the rects and paints it draws with.
  const tools = useMemo(
    () => ({ recorder: Skia.PictureRecorder(), rect: Skia.XYWHRect(0, 0, 0, 0), fill: Skia.Paint(), dot: Skia.Paint(), fade: Skia.Paint() }),
    [],
  );
  const toolsSV = useSharedValue(tools);

  // The live layers, gathered per side; worked out again only when one of
  // them changes, not every frame of the wave.
  const liveSets = useDerivedValue(() => {
    const blur = contentScreen.value ? contentScreen.value.blur : Math.max(styleSV.value.blur, NEAR);
    return {
      content: liveSet(liveRects.value, livePictures.value, 0, NEAR * k, blur * k),
      revealed: liveSet(liveRects.value, livePictures.value, 1, NEAR * k, blur * k),
    };
  });

  const picture = useDerivedValue<SkPicture>(() => {
    const p = progress.value;
    const warm = warming.value;
    const flags = flagsSV.value;
    const box = sizeSV.value;
    const cs = contentScreen.value;
    const rs = revealedScreen.value;
    const lives = liveSets.value;
    const active = p > 0 && p < 1 && !flags.plain;

    // At rest, and crossfading for reduced motion: only the live layers.
    if (!active && warm === 0) {
      const showC = flags.same || p <= 0 || flags.plain;
      const showR = !flags.same && (p >= 1 || flags.plain);
      if (!(showC && lives.content) && !(showR && lives.revealed)) return emptySV.value;
      const { recorder, rect, fade } = toolsSV.value;
      rect.setXYWH(0, 0, box.w, box.h);
      const canvas = recorder.beginRecording(rect);
      if (showC && lives.content) {
        if (flags.plain && !flags.same) {
          fade.setAlphaf(1 - p);
          canvas.saveLayer(fade);
        }
        canvas.drawPicture(lives.content.picture);
        if (flags.plain && !flags.same) canvas.restore();
      }
      if (showR && lives.revealed) {
        if (flags.plain) {
          fade.setAlphaf(p);
          canvas.saveLayer(fade);
        }
        canvas.drawPicture(lives.revealed.picture);
        if (flags.plain) canvas.restore();
      }
      return recorder.finishRecordingAsPicture();
    }

    const tuned = styleSV.value;
    const fx = paletteSV.value;
    const vw = box.w / k;
    const vh = box.h / k;
    const total = duration(tuned);
    const warmUp = !active;
    // Following a press: as deep and as strong as it reads at this point.
    const pr = pressSV.value;
    const st = pr && !warmUp ? pressedStyle(tuned, pressAt(pr, p * total)) : tuned;
    const front = waveFront(warmUp ? (st.anticipation + 0.2) / total : p, srcSV.value, vw, vh, st, focusSV.value);

    const images = (warmUp ? cs != null : fresh.value === 1 && cs != null) ? 1 : 0;
    const t = front.time;
    const since = readyAt.value < 0 ? 1 : Math.abs(t - readyAt.value);
    const gain = images === 1 ? smooth(0, GAIN_IN, since) : 0;
    const energy = warmUp ? 0 : front.energy * gain;
    const gravity = warmUp ? 0 : front.gravity * gain;
    const acting = warmUp || energy > 0;
    const same = flags.same || rs == null;
    const launched = front.launched;
    const liveRevealed = !same && launched && images === 1 ? 1 : 0;
    const handover = !same && Math.abs(t - st.anticipation) < HANDOVER;
    const floor = warmUp ? 0 : !flags.live || handover ? 1 : 0;
    const blurR = cs ? cs.blur : Math.max(st.blur, NEAR);

    const u: number[] = new Array(UNIFORM_FLOATS);
    let i = 0;
    u[i++] = front.ox;
    u[i++] = front.oy;
    u[i++] = front.spine;
    u[i++] = front.radius;
    u[i++] = front.squash;
    u[i++] = t;
    u[i++] = energy;
    u[i++] = front.swell;
    u[i++] = vw;
    u[i++] = vh;
    u[i++] = gravity;
    u[i++] = warmUp ? 0 : front.glow;
    u[i++] = front.clearRadius;
    u[i++] = warmUp ? 0 : front.rim;
    u[i++] = front.tilt;
    u[i++] = front.ring ? 1 : 0;
    u[i++] = front.hold;
    u[i++] = launched ? 1 : 0;
    u[i++] = front.hairClearRadius;
    u[i++] = vw; // uSize
    u[i++] = vh;
    u[i++] = k; // uK
    u[i++] = pd; // uPx
    u[i++] = front.hasCleared ? 0 : 1; // uContent
    u[i++] = launched ? 1 : 0; // uRevealedOn
    u[i++] = acting || gravity > 0 ? 1 : 0; // uLens
    u[i++] = same ? 1 : 0; // uSame
    u[i++] = flags.round ? 1 : 0; // uRound
    u[i++] = floor; // uFloor
    u[i++] = liveRevealed; // uLiveRevealed
    u[i++] = lives.content ? 1 : 0; // uLiveC
    u[i++] = lives.revealed && !same ? 1 : 0; // uLiveR
    u[i++] = st.amplitude;
    u[i++] = st.lensWidth;
    u[i++] = st.aberration;
    u[i++] = acting ? blurR : 0;
    u[i++] = st.blurAhead;
    u[i++] = st.blurBehind;
    u[i++] = NEAR;
    for (let j = 0; j < 27; j++) u[i++] = fx.pal[j];
    u[i++] = fx.palCount;
    u[i++] = fx.ahead[0];
    u[i++] = fx.ahead[1];
    u[i++] = fx.ahead[2];
    u[i++] = fx.behind[0];
    u[i++] = fx.behind[1];
    u[i++] = fx.behind[2];
    u[i++] = st.lead;
    u[i++] = st.tail;
    u[i++] = st.strength;
    u[i++] = st.rimWidth;
    u[i++] = st.rimSoftness;
    u[i++] = st.cornerRadius;
    u[i++] = st.rimUnevenness;
    u[i++] = st.rimPulse;
    u[i++] = st.hairlineWidth;
    u[i++] = st.hairlineOpacity;
    u[i++] = st.hairlineWhite;
    const px = pixelSV.value;
    u[i++] = px.on ? 1 : 0; // uPixel
    u[i++] = px.cell; // uCellPx
    u[i++] = px.lit; // uLitPx
    u[i++] = px.ghost; // uGhostPx
    u[i++] = px.halo; // uHalo
    u[i++] = px.dust; // uDustPx
    u[i++] = Math.max(px.trail, 0); // uDust
    u[i++] = st.anticipation; // uAnt
    u[i++] = st.linger; // uLinger
    u[i++] = Math.max(st.rimFade, 0.01); // uRimFade
    u[i++] = front.clearStart; // uClearStart
    u[i++] = front.clearEnd; // uClearEnd
    u[i++] = flags.light ? 1 : 0; // uLight
    rimLumps(t, vw, vh, st.cornerRadius, st.rimPulse, u, i);

    // Without pictures yet, the screens are clear: the lens has nothing to
    // bend, and the live views show through.
    const none = clearSV.value;
    const c = cs && images === 1 ? cs.shaders : [none, none, none];
    const r = rs && images === 1 && !same ? rs.shaders : c;
    const lc = lives.content ? lives.content.shaders : [none, none, none];
    const lr = lives.revealed && !same ? lives.revealed.shaders : [none, none, none];
    const shader = WAVE_EFFECT.makeShaderWithChildren(u, [c[0], c[1], c[2], r[0], r[1], r[2], lc[0], lc[1], lc[2], lr[0], lr[1], lr[2]]);

    const { recorder, rect, fill, dot } = toolsSV.value;
    rect.setXYWH(0, 0, box.w, box.h);
    const canvas = recorder.beginRecording(rect);
    // The warm-up frame: the whole shader, in one corner pixel, drawing
    // nothing that is not already there.
    if (warmUp) canvas.clipRect(Skia.XYWHRect(0, 0, 1, 1), ClipOp.Intersect, false);
    fill.setShader(shader);
    canvas.drawRect(rect, fill);
    fill.setShader(null);

    // The dots: flat, nothing round them. White on a dark surface,
    // near-black (0.05) on a light one.
    if (!warmUp) {
      const dots = dotsSV.value;
      const spots: number[] = new Array(Math.floor(dots.length / PARTICLE_STRIDE) * 3);
      const n = particleSpots(dots, front, srcSV.value, st, spots);
      dot.setColor(Skia.Color(flags.light ? "#0d0d0d" : "white"));
      if (px.on) {
        // Single pixels, square and crisp on the screen's own pixels,
        // the dither's size at the largest dot: they glide rather than jump
        // from cell to cell, as voice-glow's flying pixels do.
        for (let d = 0; d < n; d++) {
          const a = spots[d * 3 + 2];
          if (a <= 0.003) continue;
          dot.setAlphaf(Math.min(a, 1));
          const sidePx = Math.max(1, Math.round((px.lit * dots[d * PARTICLE_STRIDE + 10]) / st.particleSize));
          const x0 = Math.round(spots[d * 3] * k * pd - sidePx / 2) / pd;
          const y0 = Math.round(spots[d * 3 + 1] * k * pd - sidePx / 2) / pd;
          rect.setXYWH(x0, y0, sidePx / pd, sidePx / pd);
          canvas.drawRect(rect, dot);
        }
      } else {
        dot.setAntiAlias(true);
        canvas.save();
        canvas.scale(k, k);
        for (let d = 0; d < n; d++) {
          const a = spots[d * 3 + 2];
          if (a <= 0.003) continue;
          dot.setAlphaf(Math.min(a, 1));
          canvas.drawCircle(spots[d * 3], spots[d * 3 + 1], dots[d * PARTICLE_STRIDE + 10] / 2, dot);
        }
        canvas.restore();
      }
    }
    return recorder.finishRecordingAsPicture();
  });

  // ─── The live views ───
  const launchAt = resolved.anticipation / duration(resolved);
  const contentStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const flags = flagsSV.value;
    if (flags.same) return { opacity: 1 };
    if (flags.plain) return { opacity: 1 - p };
    if (p <= 0) return { opacity: 1 };
    if (p >= 1) return { opacity: 0 };
    // The revealed view is live from the launch on, once its picture is in.
    if (fresh.value === 1) return { opacity: p > launchAt ? 0 : 1 };
    // Without pictures, the views crossfade under the colour.
    return { opacity: 1 - smooth(launchAt, launchAt + (1 - launchAt) * 0.3, p) };
  });

  const showing = restSide ?? "none";
  return (
    <View
      ref={rootRef}
      collapsable={false}
      style={style}
      onLayout={handleLayout}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      {...rest}
    >
      <WaveContext.Provider value={registry}>
        {two && (
          <View
            ref={revealedRef}
            collapsable={false}
            style={StyleSheet.absoluteFill}
            pointerEvents={showing === "revealed" ? "auto" : "none"}
            accessibilityElementsHidden={showing === "content"}
            importantForAccessibility={showing === "content" ? "no-hide-descendants" : "auto"}
          >
            <SideContext.Provider value={1}>{revealedContent}</SideContext.Provider>
          </View>
        )}
        {/* The picture is taken of the inner view: a view's picture carries
            its own opacity, and the outer one fades and hides. */}
        <Animated.View
          style={[styles.content, contentStyle]}
          pointerEvents={showing === "content" || (!two && showing !== "none") ? "auto" : "none"}
          accessibilityElementsHidden={two && showing === "revealed"}
          importantForAccessibility={two && showing === "revealed" ? "no-hide-descendants" : "auto"}
        >
          <View ref={contentRef} collapsable={false} style={styles.content}>
            <SideContext.Provider value={0}>{children}</SideContext.Provider>
          </View>
        </Animated.View>
      </WaveContext.Provider>
      {size && (
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Picture picture={picture} />
        </Canvas>
      )}
      {overlay != null && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {overlay}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  content: { flexGrow: 1 },
});

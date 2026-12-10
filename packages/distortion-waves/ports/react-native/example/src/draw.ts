/* Drawing the demo's live layers with Skia, in worklets: text, the text swap,
   the check badge and the spinner — the parts of the screens that animate
   while the wave is over them, as the SwiftUI demo's do. */

import { useEffect, useRef } from "react";
import { BlurStyle, Skia, TileMode, useTypeface, type SkCanvas, type SkFont, type SkImage, type SkPaint, type SkSVG, type SkTypeface } from "@shopify/react-native-skia";
import { Easing, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from "react-native-reanimated";

// ─── Curves, as the SwiftUI demo names them ───

export const Curves = {
  wave: Easing.bezier(0.22, 1, 0.36, 1),
  easeOut: Easing.bezier(0, 0, 0.58, 1),
  easeInOut: Easing.bezier(0.42, 0, 0.58, 1),
  fill: Easing.bezier(0.34, 1.35, 0.64, 1),
  pop: Easing.bezier(0.34, 1.96, 0.94, 1),
  land: Easing.bezier(0.14, 2.56, 0.94, 1),
};

/** SwiftUI's `Spring(duration:bounce:)` as Reanimated's physics spring: the
    same stiffness and damping, so the same motion, overshoot included. */
export function swiftSpring(duration: number, bounce: number) {
  return {
    mass: 1,
    stiffness: Math.pow((2 * Math.PI) / duration, 2),
    damping: (4 * Math.PI * (1 - bounce)) / duration,
  };
}

/** A SwiftUI `SpringKeyframe` given its own `duration`: the spring is played
    fast enough to settle (to 0.1%) within the segment, as measured against
    the SwiftUI demo. Time scaled by f is stiffness × f², damping × f. */
export function swiftKeyframeSpring(duration: number, bounce: number, segment: number) {
  const s = swiftSpring(duration, bounce);
  const decay = s.damping / 2;
  const omega = Math.sqrt(s.stiffness);
  const zeta = Math.min(decay / omega, 0.999);
  const amplitude = 1 / Math.sqrt(1 - zeta * zeta);
  const settle = Math.log(amplitude / 0.001) / decay;
  const f = Math.max(settle / segment, 1);
  return { mass: 1, stiffness: s.stiffness * f * f, damping: s.damping * f };
}

/** The SwiftUI demo's `CubicKeyframe` out of the track's initial value, as
    measured from its recording: it sets off at three times the segment's
    average pace and eases to rest on the keyframe (a cubic ease-out). */
export function cubicKeyframe(u: number): number {
  "worklet";
  const r = 1 - u;
  return 1 - r * r * r;
}

// ─── Text ───

let interMedium: SkTypeface | null = null;

/** Inter Medium for the live layers, loaded once for the app: each new
    screen would otherwise fetch it again and draw nothing until it came. */
export function useInterMedium(): SkTypeface | null {
  const loaded = useTypeface(interMedium ? null : require("../assets/fonts/Inter-Medium.ttf"));
  if (loaded && !interMedium) interMedium = loaded;
  return interMedium ?? loaded;
}

/** A font of `typeface` at `size`, or null while it loads. */
export function fontOf(typeface: SkTypeface | null, size: number): SkFont | null {
  "worklet";
  return typeface ? Skia.Font(typeface, size) : null;
}

/** A run's width, with `tracking` pt between its letters. */
export function runWidth(font: SkFont, text: string, tracking = 0): number {
  "worklet";
  const widths = font.getGlyphWidths(font.getGlyphIDs(text));
  let w = 0;
  for (let i = 0; i < widths.length; i++) w += widths[i];
  return w + tracking * widths.length;
}

/** Draws a run with its left at `x` and its line's middle at `cy`, as a
    SwiftUI Text frame centres it. */
export function drawRun(canvas: SkCanvas, text: string, font: SkFont, x: number, cy: number, paint: SkPaint, tracking = 0) {
  "worklet";
  const glyphs = font.getGlyphIDs(text);
  const widths = font.getGlyphWidths(glyphs);
  const m = font.getMetrics();
  const baseline = cy - (m.ascent + m.descent) / 2;
  const positions = [];
  let at = x;
  for (let i = 0; i < glyphs.length; i++) {
    positions.push({ x: at, y: 0 });
    at += widths[i] + tracking;
  }
  canvas.drawGlyphs(glyphs, positions, 0, baseline, font, paint);
}

export function textPaint(color: string, opacity = 1, blur = 0): SkPaint {
  "worklet";
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  p.setAlphaf(Math.max(0, Math.min(1, opacity)) * p.getAlphaf());
  if (blur > 0.01) p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur / 2, true));
  return p;
}

/** transitions.dev's text swap, at `stage`: 0 at rest, 0–1 the old text
    leaving upward, 1–2 the new one arriving from below. Returns the offset,
    blur and opacity to draw the shown text with. */
export function swapLook(stage: number) {
  "worklet";
  const gone = stage <= 1 ? stage : 2 - stage;
  return { dy: (stage <= 1 ? -4 : 4) * gone, blur: 2 * gone, opacity: 1 - gone };
}

/** The text swap's state: the text shown, and where the swap is. A change
    arriving mid-swap is taken up when the old text has gone. */
export function useTextSwap<T>(value: T, instant = false): { shown: SharedValue<T>; stage: SharedValue<number> } {
  const shown = useSharedValue(value);
  const stage = useSharedValue(0);
  const target = useRef(value);
  const swapping = useRef(false);
  useEffect(() => {
    target.current = value;
    if (instant) {
      shown.value = value;
      stage.value = 0;
      return;
    }
    if (swapping.current || shown.value === value) return;
    const swap = () => {
      swapping.current = true;
      stage.value = withTiming(1, { duration: 150, easing: Curves.easeInOut });
      setTimeout(() => {
        shown.value = target.current;
        stage.value = withTiming(2, { duration: 150, easing: Curves.easeInOut });
        setTimeout(() => {
          stage.value = 0;
          swapping.current = false;
          if (shown.value !== target.current) swap();
        }, 160);
      }, 160);
    };
    swap();
  }, [value, instant, shown, stage]);
  return { shown, stage };
}

// ─── The check badge ───

/** The badge's animated values: transitions-pro's spinner-check morph,
    starting from an avatar (CheckBadge in the SwiftUI demo). */
export interface BadgeMotion {
  avatar: SharedValue<number>;
  disc: SharedValue<number>;
  trim: SharedValue<number>;
  /** 0 at the avatar's size, 1 at the done size (overshooting on the pop). */
  pop: SharedValue<number>;
  hop: SharedValue<number>;
  blur: SharedValue<number>;
}

export function useBadgeMotion(done: boolean, doneSize: number, instant = false): BadgeMotion {
  const avatar = useSharedValue(done ? 0 : 1);
  const disc = useSharedValue(done ? 1 : 0);
  const trim = useSharedValue(done ? 1 : 0);
  const pop = useSharedValue(done ? 1 : 0);
  const hop = useSharedValue(0);
  const blur = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (instant) {
      avatar.value = done ? 0 : 1;
      disc.value = done ? 1 : 0;
      trim.value = done ? 1 : 0;
      pop.value = done ? 1 : 0;
      hop.value = 0;
      blur.value = 0;
      return;
    }
    const fill = 350;
    const revert = { duration: 250, easing: Curves.wave };
    if (done) {
      avatar.value = withTiming(0, { duration: fill * 0.7, easing: Curves.easeOut });
      disc.value = withTiming(1, { duration: fill, easing: Curves.fill });
      trim.value = withDelay(fill + 80 - 200, withTiming(1, { duration: 600, easing: Curves.wave }));
      pop.value = withTiming(1, { duration: 350, easing: Curves.pop });
      // Up, then down with an overshoot: on the way to the check only.
      hop.value = withSequence(
        withTiming((6 * doneSize) / 62, { duration: 250, easing: Curves.fill }),
        withTiming(0, { duration: 300, easing: Curves.land }),
      );
    } else {
      avatar.value = withTiming(1, revert);
      disc.value = withTiming(0, revert);
      trim.value = withTiming(0, revert);
      pop.value = withTiming(0, revert);
      hop.value = 0;
    }
    // The cross-blur, both ways.
    blur.value = withSequence(
      withTiming((1.5 * doneSize) / 62, { duration: fill * 0.45, easing: Curves.fill }),
      withTiming(0, { duration: 250, easing: Curves.wave }),
    );
  }, [done, instant, doneSize, avatar, disc, trim, pop, hop, blur]);
  return { avatar, disc, trim, pop, hop, blur };
}

export interface BadgeLook {
  restSize: number;
  doneSize: number;
  /** The check's three points, in a disc `unit` pt across. */
  check: [number, number][];
  unit: number;
  lineWidth: number;
}

export const TRANSFER_BADGE: BadgeLook = {
  restSize: 76,
  doneSize: 62,
  check: [[19.8, 31], [27.2667, 39], [42.2, 23]],
  unit: 62,
  lineWidth: 4,
};

export const USDC_BADGE: BadgeLook = {
  restSize: 64,
  doneSize: 52,
  check: [[18, 26], [23.3333, 32], [34, 20]],
  unit: 52,
  lineWidth: 3,
};

/** The faint light catching the top and bottom of round controls. */
function rimStroke(canvas: SkCanvas, cx: number, cy: number, r: number) {
  "worklet";
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setStyle(1);
  p.setStrokeWidth(0.75);
  p.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: cx, y: cy - r },
      { x: cx, y: cy + r },
      [Skia.Color("rgba(255,255,255,0.24)"), Skia.Color("rgba(255,255,255,0.04)"), Skia.Color("rgba(255,255,255,0.24)")],
      null,
      TileMode.Clamp,
    ),
  );
  canvas.drawCircle(cx, cy, r - 0.375, p);
}

/** The avatar inside the badge: a photo, or a vector token. */
export type BadgeFace = { image: SkImage | null } | { svg: SkSVG | null; shadowed: true };

/** Draws the badge centred at (cx, cy). */
export function drawBadge(canvas: SkCanvas, cx: number, cy: number, look: BadgeLook, m: { avatar: number; disc: number; trim: number; pop: number; hop: number; blur: number }, face: BadgeFace) {
  "worklet";
  const size = look.restSize + (look.doneSize - look.restSize) * m.pop;
  const r = Math.max(size / 2, 0.5);
  canvas.save();
  canvas.translate(0, -m.hop);
  const layered = m.blur > 0.01;
  if (layered) {
    const lp = Skia.Paint();
    lp.setImageFilter(Skia.ImageFilter.MakeBlur(m.blur / 2, m.blur / 2, TileMode.Decal, null));
    canvas.saveLayer(lp);
  }
  // The avatar, fading as the green disc fades in over it.
  if (m.avatar > 0.001) {
    const ap = Skia.Paint();
    ap.setAlphaf(Math.min(m.avatar, 1));
    canvas.saveLayer(ap);
    if ("image" in face) {
      if (face.image) {
        canvas.save();
        canvas.clipPath(Skia.PathBuilder.Make().addCircle(cx, cy, r).build(), 1, true);
        const img = face.image;
        const s = Math.max((r * 2) / img.width(), (r * 2) / img.height());
        const w = img.width() * s;
        const h = img.height() * s;
        canvas.drawImageRect(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(cx - w / 2, cy - h / 2, w, h), Skia.Paint());
        canvas.restore();
      }
      rimStroke(canvas, cx, cy, r);
    } else {
      // A hairline of shadow round the token, and its soft drop.
      const sh = Skia.Paint();
      sh.setAntiAlias(true);
      sh.setColor(Skia.Color("rgba(0,0,0,0.04)"));
      sh.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 1.5, true));
      canvas.drawCircle(cx, cy + 2, r, sh);
      const ring = Skia.Paint();
      ring.setAntiAlias(true);
      ring.setStyle(1);
      ring.setStrokeWidth(1);
      ring.setColor(Skia.Color("rgba(0,0,0,0.12)"));
      canvas.drawCircle(cx, cy, r, ring);
      if (face.svg) {
        canvas.save();
        canvas.translate(cx - r, cy - r);
        canvas.scale((r * 2) / 64, (r * 2) / 64);
        canvas.drawSvg(face.svg, 64, 64);
        canvas.restore();
      }
      rimStroke(canvas, cx, cy, r);
    }
    canvas.restore();
  }
  // The design's green badge: #35BA00, a white highlight under its top edge,
  // a faint inner ring and two soft shadows.
  if (m.disc > 0.001) {
    const dp = Skia.Paint();
    dp.setAlphaf(Math.min(Math.max(m.disc, 0), 1));
    canvas.saveLayer(dp);
    const s1 = Skia.Paint();
    s1.setAntiAlias(true);
    s1.setColor(Skia.Color("rgba(0,0,0,0.08)"));
    s1.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 1, true));
    canvas.drawCircle(cx, cy + 1, r, s1);
    const s2 = Skia.Paint();
    s2.setAntiAlias(true);
    s2.setColor(Skia.Color("rgba(0,0,0,0.1)"));
    s2.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 0.25, true));
    canvas.drawCircle(cx, cy + 1, r, s2);
    const fill = Skia.Paint();
    fill.setAntiAlias(true);
    fill.setColor(Skia.Color("#35BA00"));
    canvas.drawCircle(cx, cy, r, fill);
    canvas.save();
    canvas.clipPath(Skia.PathBuilder.Make().addCircle(cx, cy, r).build(), 1, true);
    const hi = Skia.Paint();
    hi.setAntiAlias(true);
    hi.setStyle(1);
    hi.setStrokeWidth(2);
    hi.setColor(Skia.Color("rgba(255,255,255,0.39)"));
    hi.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 0.5, true));
    canvas.drawCircle(cx, cy - 1, r + 1, hi);
    canvas.restore();
    const ring = Skia.Paint();
    ring.setAntiAlias(true);
    ring.setStyle(1);
    ring.setStrokeWidth(1);
    ring.setColor(Skia.Color("rgba(255,255,255,0.05)"));
    canvas.drawCircle(cx, cy, r - 0.5, ring);
    canvas.restore();
  }
  // The check, drawing itself.
  if (m.trim > 0.001) {
    const k = (r * 2) / look.unit;
    const pts = look.check.map(([x, y]) => ({ x: cx - r + x * k, y: cy - r + y * k }));
    const l1 = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const l2 = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
    const want = Math.min(m.trim, 1) * (l1 + l2);
    const path = Skia.PathBuilder.Make();
    path.moveTo(pts[0].x, pts[0].y);
    if (want <= l1) {
      const f = want / l1;
      path.lineTo(pts[0].x + (pts[1].x - pts[0].x) * f, pts[0].y + (pts[1].y - pts[0].y) * f);
    } else {
      path.lineTo(pts[1].x, pts[1].y);
      const f = (want - l1) / l2;
      path.lineTo(pts[1].x + (pts[2].x - pts[1].x) * f, pts[1].y + (pts[2].y - pts[1].y) * f);
    }
    const cp = Skia.Paint();
    cp.setAntiAlias(true);
    cp.setStyle(1);
    cp.setStrokeWidth(look.lineWidth);
    cp.setStrokeCap(1);
    cp.setStrokeJoin(1);
    cp.setColor(Skia.Color("white"));
    canvas.drawPath(path.build(), cp);
  }
  if (layered) canvas.restore();
  canvas.restore();
}

// ─── The spinner ───

/** The design's spinner at `turn` (0–1), 20pt, centred at (cx, cy). */
export function drawSpinner(canvas: SkCanvas, cx: number, cy: number, turn: number, opacity: number) {
  "worklet";
  canvas.save();
  canvas.translate(cx, cy);
  canvas.rotate(turn * 360, 0, 0);
  const track = Skia.Paint();
  track.setAntiAlias(true);
  track.setStyle(1);
  track.setStrokeWidth(2);
  track.setColor(Skia.Color("#BFBFBF"));
  track.setAlphaf(opacity);
  canvas.drawCircle(0, 0, 9, track);
  const arc = Skia.Paint();
  arc.setAntiAlias(true);
  arc.setStyle(1);
  arc.setStrokeWidth(2);
  arc.setStrokeCap(1);
  arc.setColor(Skia.Color("black"));
  arc.setAlphaf(opacity);
  canvas.drawPath(Skia.PathBuilder.Make().addArc(Skia.XYWHRect(-9, -9, 18, 18), -90, 108).build(), arc);
  canvas.restore();
}

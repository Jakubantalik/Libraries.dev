/* The transfer review, as the SwiftUI demo's Send money prototype: tap
   Confirm and everything falls toward the button for a moment, then the wave
   opens from it, sweeping the screen as the avatar morphs into the check and
   the amount moves up above the recipient, its colour staying on the
   display's edges. The horizontal type opens the same way from the left edge.

   The wave answers how hard Confirm is pressed: a firm press gathers longer
   and deeper and sends a stronger wave, a light tap is quick and subtle.

   Both sides of the wave are the same screen, morphing in place: the hero
   that morphs is a live layer, which the wave draws every frame, bent and
   blurred with the rest. */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Canvas, Picture, Skia, useImage, type SkCanvas, type SkTypeface } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { defaultStyle, duration, DistortionWave, WaveLive, type DistortionWaveHandle, type Point, type ViewInstance } from "react-native-distortion-waves";

import { useFrameStats } from "./bench";
import { DetailsCard, RoundButton } from "./components";
import { cubicKeyframe, Curves, drawBadge, useInterMedium, drawRun, fontOf, runWidth, swiftKeyframeSpring, swiftSpring, textPaint, TRANSFER_BADGE, useBadgeMotion } from "./draw";
import { DISPLAY_RADIUS, Ink, Tune } from "./theme";

const Transfer = {
  amount: "$1,250.00",
  recipient: "Maya Chen",
  details: [
    { label: "From", value: "Everyday ·· 4821" },
    { label: "Arrives", value: "In seconds" },
    { label: "Fee", value: "Free" },
    { label: "Fee", value: "Free" },
    { label: "Note", value: "Studio rent" },
  ],
};

type Phase = "review" | "sending" | "sent" | "returning";

/** The launch's thump, firmer for a firmer press: a usual one is the medium
    impact it always was. */
export function launchHaptic(pressure: number) {
  const style = pressure < 0.3 ? Haptics.ImpactFeedbackStyle.Light : pressure > 0.7 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium;
  Haptics.impactAsync(style);
}

const HERO = { width: 362, height: 240 };

export function SendMoney({ type, held, heldSent, auto, stats, look = "glow" }: { type: "vertical" | "horizontal"; held?: number | null; heldSent?: boolean; auto?: boolean; stats?: boolean; look?: "glow" | "dither" }) {
  const insets = useSafeAreaInsets();
  const style = defaultStyle(type);
  const [phase, setPhase] = useState<Phase>("review");
  const [sent, setSent] = useState(!!heldSent);
  const [textSent, setTextSent] = useState(!!heldSent);
  const [title, setTitle] = useState(heldSent ? "Done" : "Confirm");
  const [instant, setInstant] = useState(false);
  const [focus, setFocus] = useState<Point | null>(null);
  /** From the tap until the front leaves: the button squeezes in with the rest. */
  const [gathering, setGathering] = useState(false);
  const tappedAt = useRef(0);
  const wave = useRef<DistortionWaveHandle>(null);
  const button = useRef<ViewInstance>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [height, setHeight] = useState(874);

  const after = useCallback((seconds: number, work: () => void) => {
    timers.current.push(setTimeout(work, seconds * 1000));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Straight back to the review, in one frame: no wave, no morph, no title change. */
  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    wave.current?.reset();
    setInstant(true);
    setPhase("review");
    setSent(false);
    setTextSent(false);
    setTitle("Confirm");
    setGathering(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)));
  }, []);

  const tap = useCallback(
    (e?: GestureResponderEvent) => {
      if (e) setFocus({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
      if (phase === "review") {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
        setPhase("sending");
        setGathering(true);
        tappedAt.current = performance.now();
        // The rest is timed from the launch, which follows the press.
      } else if (phase === "sent") {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        setPhase("returning");
        setSent(false);
        setTextSent(false);
        // As the front lands back on the button.
        after((duration(style) / style.returnSpeed) * 0.42, () => setTitle("Confirm"));
      }
    },
    [phase, style, after, reset],
  );

  /** The front has left the button: how long that took followed the press. */
  const launched = useCallback(
    (pressure: number) => {
      if (__DEV__) console.log(`PRESS ${pressure.toFixed(2)}, launched ${Math.round(performance.now() - tappedAt.current)}ms after the tap`);
      setGathering(false);
      launchHaptic(pressure);
      // Just after the front has passed the hero: the morph plays out as the
      // blur clears. The text goes first; the button goes to Done as the
      // check lands.
      const morph = style.travel * 0.18;
      after(Math.max(morph - Tune.textLead, 0), () => setTextSent(true));
      after(morph, () => {
        setSent(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setTitle("Done");
      });
      // Readable from here, though the edges are still lit: Done takes a tap.
      after(style.travel * 0.8, () => setPhase("sent"));
      const landed = Math.max(duration(style) - style.anticipation, style.travel * 0.8);
      after(landed + Tune.resetAfter, reset);
    },
    [style, after, reset],
  );

  const onFinish = useCallback(() => setPhase((p) => (p === "returning" ? "review" : p)), []);
  // ?auto=1 sends again every time the screen is back at its review, and
  // logs each wave's frame times.
  useFrameStats(type, phase === "sending" || phase === "sent", !!auto || !!stats);
  useEffect(() => {
    if (!auto || phase !== "review") return;
    const t = setTimeout(() => tap(), 1200);
    return () => clearTimeout(t);
  }, [auto, phase, tap]);
  const edge = { x: 0, y: height / 2 - 137, w: 24, h: 274 };
  const takesTaps = phase === "review" || phase === "sent";

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      <DistortionWave
        look={look}
        ref={wave}
        style={StyleSheet.absoluteFill}
        type={type}
        revealed={phase === "sending" || phase === "sent"}
        source={type === "horizontal" ? edge : button}
        focus={focus}
        waveStyle={{ cornerRadius: DISPLAY_RADIUS }}
        scrub={held ?? null}
        recapture={false}
        pressure
        onLaunch={launched}
        onFinish={onFinish}
        overlay={
          <>
            <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 14 }]} pointerEvents="box-none">
              <SendButton
                ref={button}
                title={title}
                gulpDuration={style.anticipation}
                gathering={gathering}
                enabled={takesTaps}
                onPressIn={tap}
              />
            </View>
            {type === "horizontal" && (
              <Pressable style={[styles.edge, { top: edge.y, height: edge.h }]} onPressIn={takesTaps ? tap : undefined}>
                <EdgeHandle lit={phase === "sending"} />
              </Pressable>
            )}
          </>
        }
      >
        <TransferScreen top={insets.top} sent={sent} textSent={textSent} instant={instant} />
      </DistortionWave>
    </View>
  );
}

function TransferScreen({ top, sent, textSent, instant }: { top: number; sent: boolean; textSent: boolean; instant: boolean }) {
  return (
    <View style={[styles.screen, { paddingTop: top + 6 }]}>
      <View style={styles.backRow}>
        <RoundButton icon="chevron" nudge={-1} />
      </View>
      <View style={styles.hero}>
        <TransferHero sent={sent} textSent={textSent} instant={instant} />
      </View>
      <DetailsCard rows={Transfer.details} />
    </View>
  );
}

/** Avatar, recipient and amount, morphing between the review and the receipt:
    a live layer, so the morph plays under the wave. */
function TransferHero({ sent, textSent, instant }: { sent: boolean; textSent: boolean; instant: boolean }) {
  const avatar = useImage(require("../assets/maya-chen.jpg"));
  const medium = useInterMedium();
  const badge = useBadgeMotion(sent, TRANSFER_BADGE.doneSize, instant);

  // The amount moving up above the recipient, "Sending to" making way for it
  // and "sent to" settling in under it.
  const amount = useSharedValue(textSent ? 1 : 0);
  const sendingOut = useSharedValue(textSent ? 1 : 0);
  const sentIn = useSharedValue(textSent ? 1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const to = textSent ? 1 : 0;
    if (instant) {
      amount.value = to;
      sendingOut.value = to;
      sentIn.value = to;
      return;
    }
    amount.value = withTiming(to, { duration: textSent ? 700 : 350, easing: Curves.wave });
    sendingOut.value = textSent ? withTiming(1, { duration: 200, easing: Curves.easeOut }) : withDelay(100, withTiming(0, { duration: 350, easing: Curves.wave }));
    sentIn.value = textSent ? withDelay(200, withTiming(1, { duration: 700, easing: Curves.wave })) : withTiming(0, { duration: 150, easing: Curves.easeOut });
  }, [textSent, instant, amount, sendingOut, sentIn]);

  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-24, -24, HERO.width + 48, HERO.height + 48));
    const size = TRANSFER_BADGE.restSize + (TRANSFER_BADGE.doneSize - TRANSFER_BADGE.restSize) * badge.pop.value;
    drawBadge(
      canvas,
      HERO.width / 2,
      size / 2,
      TRANSFER_BADGE,
      { avatar: badge.avatar.value, disc: badge.disc.value, trim: badge.trim.value, pop: badge.pop.value, hop: badge.hop.value, blur: badge.blur.value },
      { image: avatar },
    );
    drawHeroText(canvas, medium, amount.value, sendingOut.value, sentIn.value);
    return recorder.finishRecordingAsPicture();
  });

  return <WaveLive picture={picture} style={{ width: HERO.width, height: HERO.height }} />;
}

function drawHeroText(canvas: SkCanvas, medium: SkTypeface | null, a: number, out: number, inn: number) {
  "worklet";
  const mix = (from: number, to: number) => from + (to - from) * a;
  // "$1,250.00" between its places: 53pt under the recipient, 21pt above it,
  // drawn at each size on the way so it stays crisp.
  const big = fontOf(medium, mix(53, 21));
  if (big) {
    const tracking = mix(-1.6, 0);
    const w = runWidth(big, Transfer.amount, tracking);
    drawRun(canvas, Transfer.amount, big, mix(181, 179) - w / 2, mix(121 + 32, 90 + 14), textPaint("white"), tracking);
  }
  // "Sending to Maya Chen" makes way for the amount coming up…
  const f16 = fontOf(medium, 16);
  if (f16 && out < 0.999) {
    const lead = "Sending to ";
    const lw = runWidth(f16, lead);
    const nw = runWidth(f16, Transfer.recipient);
    const x = HERO.width / 2 - (lw + nw) / 2;
    const y = 94 + 9.5 - 10 * out;
    drawRun(canvas, lead, f16, x, y, textPaint(Ink.faint, 1 - out, 6 * out));
    drawRun(canvas, Transfer.recipient, f16, x + lw, y, textPaint(Ink.soft, 1 - out, 6 * out));
  }
  // …and "sent to Maya Chen" settles in under it.
  const f21 = fontOf(medium, 21);
  if (f21 && inn > 0.001) {
    const text = `sent to ${Transfer.recipient}`;
    const w = runWidth(f21, text);
    drawRun(canvas, text, f21, 179 - w / 2, 118 + 14 + 8 * (1 - inn), textPaint(Ink.faint, inn, 6 * (1 - inn)));
  }
}

// ─── The button ───

/** The demo's springs, as the SwiftUI demo sets them. */
const PRESS = swiftSpring(0.28, 0.35);
const LET_GO = swiftKeyframeSpring(0.42, 0.45, 0.5);
const TITLE = swiftSpring(0.38, 0.1);
/** The press spring's velocity one frame into a press toward 0.965, per second. */
const CANCELLED_PRESS = (() => {
  const target = 0.965;
  const decay = PRESS.damping / 2;
  const omega = Math.sqrt(PRESS.stiffness);
  const wd = Math.sqrt(omega * omega - decay * decay);
  const t = 1 / 60;
  return -(1 - target) * Math.exp(-decay * t) * ((omega * omega) / wd) * Math.sin(wd * t);
})();

/** Confirm / Done. The touch that starts the wave only just lets it give
    (its press is cancelled as it stops taking touches); it is pulled in with
    everything else over the anticipation as tuned, then let go with a bounce
    as the wave leaves — wherever the press has got it to by then: a light tap
    launches before it is all the way in. */
const SendButton = React.forwardRef<
  ViewInstance,
  { title: string; gulpDuration: number; gathering: boolean; enabled: boolean; onPressIn: (e: GestureResponderEvent) => void }
>(function SendButton({ title, gulpDuration, gathering, enabled, onPressIn }, ref) {
  const press = useSharedValue(1);
  const gulp = useSharedValue(1);
  const scaled = useAnimatedStyle(() => ({ transform: [{ scale: press.value * gulp.value }] }));
  const wasGathering = useRef(false);
  useEffect(() => {
    if (wasGathering.current && !gathering) gulp.value = withSpring(1, LET_GO);
    wasGathering.current = gathering;
  }, [gathering, gulp]);
  return (
    // Not `disabled`, which would cut the press short on the JS side.
    <View pointerEvents={enabled ? "auto" : "none"}>
      <Pressable
        ref={ref}
        onPressIn={(e) => {
          // The press starts the wave, and the button stops taking touches as
          // it does, which cancels the press a frame in: it only just begins
          // to give, then springs back with what it had picked up.
          press.value = withSpring(1, { ...PRESS, velocity: CANCELLED_PRESS });
          // Started here rather than from the render the tap causes: a frame sooner.
          gulp.value = withTiming(0.93, { duration: gulpDuration * 1000, easing: cubicKeyframe });
          onPressIn(e);
        }}
      >
        <Animated.View style={[styles.button, scaled]}>
          <SwapTitle title={title} />
        </Animated.View>
      </Pressable>
    </View>
  );
});

/** The button's title, swapped as SwiftUI's `.blurReplace`: the old one fades
    and blurs away while the new one comes into focus in its place, both so
    blurred while they cross that they never read over each other. */
function SwapTitle({ title }: { title: string }) {
  const medium = useInterMedium();
  const width = useWindowDimensions().width - 40;
  const [pair, setPair] = useState({ from: title, to: title });
  const t = useSharedValue(1);
  useEffect(() => {
    if (title === pair.to) return;
    setPair({ from: pair.to, to: title });
    t.value = 0;
    t.value = withSpring(1, TITLE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);
  const { from, to } = pair;
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, 58));
    const font = fontOf(medium, 17);
    if (font) {
      const p = Math.min(Math.max(t.value, 0), 1);
      // Gone: 0 shows the text, 1 has it faded and blurred out. Its opacity
      // goes sooner than its blur comes, so the two never read together.
      const draw = (text: string, gone: number) => {
        if (gone >= 0.999) return;
        const w = runWidth(font, text);
        drawRun(canvas, text, font, width / 2 - w / 2, 29, textPaint(Ink.page, (1 - gone) * (1 - gone), 12 * gone));
      };
      if (from !== to) draw(from, p);
      draw(to, from !== to ? 1 - p : 0);
    }
    return recorder.finishRecordingAsPicture();
  });
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  );
}

/** The horizontal wave's handle on the left edge: a pill that brightens while the wave is out. */
function EdgeHandle({ lit }: { lit: boolean }) {
  const o = useSharedValue(lit ? 0.7 : 0.32);
  useEffect(() => {
    o.value = withTiming(lit ? 0.7 : 0.32, { duration: 200, easing: Curves.easeOut });
  }, [lit, o]);
  const s = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.handle, s]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Ink.page, paddingHorizontal: 20 },
  backRow: { flexDirection: "row" },
  hero: { marginTop: 93, height: HERO.height, alignItems: "center" },
  bottom: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 20 },
  button: { height: 58, borderRadius: 29, backgroundColor: Ink.button, overflow: "hidden" },
  edge: { position: "absolute", left: 0, width: 44, justifyContent: "center" },
  handle: { width: 5, height: 64, borderRadius: 2.5, backgroundColor: "white", marginLeft: 6 },
});

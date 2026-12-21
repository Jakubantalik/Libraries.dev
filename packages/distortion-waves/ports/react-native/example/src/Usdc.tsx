/* Sending USDC from a sheet over the blurred home screen, as the SwiftUI
   demo's USDC prototype: tap Send and the status and button swap to Sending…
   and Processing…, then everything in the sheet falls toward the token for a
   moment and a ring of green spreads from it as the token morphs into the
   success check, its colour staying on the sheet's edges.

   The token, the status and the button morph while the ring is over them, so
   they are live layers: the wave draws them every frame, bent with the rest. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { Easing, useDerivedValue, useSharedValue, withRepeat, withSpring, withTiming, cancelAnimation, type SharedValue } from "react-native-reanimated";
import { Skia } from "@shopify/react-native-skia";
import * as Haptics from "expo-haptics";
import { launchHaptic } from "./SendMoney";
import { defaultStyle, duration, DistortionWave, WaveLive, type DistortionWaveHandle, type ViewInstance } from "react-native-distortion-waves";

import { useFrameStats } from "./bench";
import { DetailsCard, RoundButton } from "./components";
import { Curves, drawBadge, drawRun, drawSpinner, useInterMedium, fontOf, runWidth, swapLook, swiftSpring, textPaint, USDC_BADGE, useBadgeMotion, useTextSwap } from "./draw";
import { Icon, SVG } from "./icons";
import { Ink, Inter, Tune } from "./theme";

/** The button's press, as the SwiftUI demo's PressScale spring. */
const PRESS = swiftSpring(0.28, 0.35);

const Usdc = {
  amount: "11.054 USDC",
  date: "Oct 3, 2026 at 8:55 AM",
  /** As the design has it, the review already says Sent. */
  reviewStatus: "Sent",
  sendingStatus: "Sending...",
  sentStatus: "Sent",
  details: [
    { label: "To", value: "HTjz…sUjs", accessory: "copy" as const },
    { label: "Onchain transaction", value: "3dpD…vfg8", accessory: "copy" as const },
    { label: "Onchain fees", value: "0.00206 SOL", accessory: "disclosure" as const },
  ],
};

type Action = "send" | "processing" | "done";
const TITLES: Record<Action, string> = { send: "Send", processing: "Processing...", done: "Done" };
type Phase = "review" | "processing" | "sending" | "sent" | "returning";

const RADIUS = 48;

export function UsdcPrototype({ held, heldSent, auto, look = "glow" }: { held?: number | null; heldSent?: boolean; auto?: boolean; look?: "glow" | "dither" }) {
  const insets = useSafeAreaInsets();
  const style = defaultStyle("center");
  const [phase, setPhase] = useState<Phase>("review");
  const [status, setStatus] = useState(heldSent ? Usdc.sentStatus : Usdc.reviewStatus);
  const [action, setAction] = useState<Action>(heldSent ? "done" : "send");
  const [badgeDone, setBadgeDone] = useState(!!heldSent);
  const [instant, setInstant] = useState(false);
  const pressed = useSharedValue(1);
  const wave = useRef<DistortionWaveHandle>(null);
  const token = useRef<ViewInstance>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const after = useCallback((seconds: number, work: () => void) => {
    timers.current.push(setTimeout(work, seconds * 1000));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Straight back to the review, in one frame: no wave, no morph, no swap. */
  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    wave.current?.reset();
    setInstant(true);
    setPhase("review");
    setStatus(Usdc.reviewStatus);
    setAction("send");
    setBadgeDone(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)));
  }, []);

  const tap = useCallback(() => {
    if (phase === "review") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
      setPhase("processing");
      setStatus(Usdc.sendingStatus);
      setAction("processing");
      // The wave leaves the token once it has processed: first the pull, as
      // long as the press was firm. The rest is timed from the launch.
      after(Tune.processing, () => setPhase("sending"));
    } else if (phase === "sent") {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      setPhase("returning");
      setBadgeDone(false);
      // As the ring lands back on the token.
      after((duration(style) / style.returnSpeed) * 0.42, () => {
        setStatus(Usdc.reviewStatus);
        setAction("send");
      });
    }
  }, [phase, style, after, reset]);

  /** The ring has left the token. */
  const launched = useCallback(
    (pressure: number) => {
      if (__DEV__) console.log(`PRESS ${pressure.toFixed(2)}`);
      launchHaptic(pressure);
      // Just after the ring has left the token, while it is still blurred:
      // the morph plays out as it comes back into focus. The text goes first,
      // from the launch at the earliest: how long the pull takes follows the press.
      const morph = style.travel * 0.03;
      after(Math.max(morph - Tune.textLead, 0), () => {
        setStatus(Usdc.sentStatus);
        setAction("done");
      });
      after(morph, () => {
        setBadgeDone(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      });
      after(style.travel * 0.8, () => setPhase("sent"));
      const landed = Math.max(duration(style) - style.anticipation, style.travel * 0.8);
      after(landed + Tune.resetAfter, reset);
    },
    [style, after, reset],
  );

  const onFinish = useCallback(() => setPhase((p) => (p === "returning" ? "review" : p)), []);
  useFrameStats("usdc", phase === "sending" || phase === "sent", !!auto);
  useEffect(() => {
    if (!auto || phase !== "review") return;
    const t = setTimeout(() => tap(), 1200);
    return () => clearTimeout(t);
  }, [auto, phase, tap]);
  const takesTaps = phase === "review" || phase === "sent";

  return (
    <View style={StyleSheet.absoluteFill}>
      <PhantomBackdrop top={insets.top} />
      <View style={styles.sheetSpot} pointerEvents="box-none">
        <View>
          <DistortionWave
        look={look}
            ref={wave}
            type="center"
            style={styles.sheet}
            revealed={phase === "sending" || phase === "sent"}
            source={token}
            scrub={held ?? null}
            recapture={false}
            pressure
            onLaunch={launched}
            onFinish={onFinish}
            overlay={
              <>
                {/* The buttons are drawn inside the wave, which bends them with
                    everything else; these take the taps. */}
                <Pressable style={styles.closeHit} onPress={reset} accessibilityLabel="Close" />
                <Pressable
                  style={styles.buttonHit}
                  disabled={!takesTaps}
                  onPressIn={() => {
                    pressed.value = withSpring(0.965, PRESS);
                  }}
                  onPressOut={() => {
                    pressed.value = withSpring(1, PRESS);
                  }}
                  onPress={tap}
                  accessibilityLabel={TITLES[action]}
                />
              </>
            }
          >
            <UsdcSheet tokenRef={token} status={status} action={action} badgeDone={badgeDone} pressed={pressed} instant={instant} />
          </DistortionWave>
          <View style={styles.border} pointerEvents="none" />
        </View>
      </View>
    </View>
  );
}

function UsdcSheet({
  tokenRef,
  status,
  action,
  badgeDone,
  pressed,
  instant,
}: {
  tokenRef: React.RefObject<ViewInstance | null>;
  status: string;
  action: Action;
  badgeDone: boolean;
  pressed: SharedValue<number>;
  instant: boolean;
}) {
  return (
    <View style={styles.sheetContent}>
      <View style={{ height: 14 + 6 + 6 }} />
      <View style={styles.hero}>
        <View ref={tokenRef} collapsable={false} style={styles.tokenSlot}>
          <Token done={badgeDone} instant={instant} />
        </View>
        <View style={styles.lines}>
          <Status text={status} instant={instant} />
          <Text style={styles.amount}>{Usdc.amount}</Text>
          <Text style={styles.date}>{Usdc.date}</Text>
        </View>
      </View>
      <View style={{ height: 26 }} />
      <View style={{ gap: 16 }}>
        <DetailsCard rows={Usdc.details} inset={1} />
        <SheetButton action={action} pressed={pressed} instant={instant} />
      </View>
      <View style={styles.close}>
        <RoundButton icon="xmark" shadowed />
      </View>
    </View>
  );
}

/** The USDC token, morphing into the success check in its 64pt slot. */
function Token({ done, instant }: { done: boolean; instant: boolean }) {
  const svg = useMemo(() => Skia.SVG.MakeFromString(SVG.usdc), []);
  const badge = useBadgeMotion(done, USDC_BADGE.doneSize, instant);
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-24, -24, 112, 112));
    drawBadge(
      canvas,
      32,
      32,
      USDC_BADGE,
      { avatar: badge.avatar.value, disc: badge.disc.value, trim: badge.trim.value, pop: badge.pop.value, hop: badge.hop.value, blur: badge.blur.value },
      { svg, shadowed: true },
    );
    return recorder.finishRecordingAsPicture();
  });
  return <WaveLive picture={picture} style={{ width: 64, height: 64 }} />;
}

/** The status line, with transitions.dev's text swap. */
function Status({ text, instant }: { text: string; instant: boolean }) {
  const medium = useInterMedium();
  const { shown, stage } = useTextSwap(text, instant);
  const picture = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-40, -12, 280, 43));
    const font = fontOf(medium, 16);
    if (font) {
      const look = swapLook(stage.value);
      const w = runWidth(font, shown.value);
      drawRun(canvas, shown.value, font, 100 - w / 2, 9.5 + look.dy, textPaint(Ink.faint, look.opacity, look.blur));
    }
    return recorder.finishRecordingAsPicture();
  });
  return <WaveLive picture={picture} style={{ width: 200, height: 19 }} />;
}

/** Send, then Processing… under a spinner, dimmed, then Done; each swap is
    the text swap. All of it a live layer, so it swaps under the wave. */
function SheetButton({ action, pressed, instant }: { action: Action; pressed: SharedValue<number>; instant: boolean }) {
  const medium = useInterMedium();
  const { shown, stage } = useTextSwap(action, instant);
  const [width, setWidth] = useState(0);
  const dim = useSharedValue(action === "processing" ? 0.8 : 1);
  const turn = useSharedValue(0);
  useEffect(() => {
    dim.value = instant ? (action === "processing" ? 0.8 : 1) : withTiming(action === "processing" ? 0.8 : 1, { duration: 150, easing: Curves.easeInOut });
  }, [action, instant, dim]);
  useEffect(() => {
    // Turns only while it shows.
    if (action === "processing") turn.value = withRepeat(withTiming(turn.value + 1, { duration: 800, easing: Easing.linear }), -1, false);
    else {
      const id = setTimeout(() => cancelAnimation(turn), 400);
      return () => clearTimeout(id);
    }
  }, [action, turn]);

  const picture = useDerivedValue(() => {
    const w = width;
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(-8, -8, w + 16, 74));
    const s = pressed.value;
    canvas.save();
    canvas.translate(w / 2, 29);
    canvas.scale(s, s);
    canvas.translate(-w / 2, -29);
    const layer = Skia.Paint();
    layer.setAlphaf(dim.value);
    canvas.saveLayer(layer);
    const bg = Skia.Paint();
    bg.setAntiAlias(true);
    bg.setColor(Skia.Color(Ink.button));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, w, 58), 29, 29), bg);
    const font = fontOf(medium, 17);
    if (font && w > 0) {
      const look = swapLook(stage.value);
      const title = shown.value === "send" ? "Send" : shown.value === "processing" ? "Processing..." : "Done";
      const tw = runWidth(font, title);
      const spin = shown.value === "processing" ? 28 : 0;
      const x = w / 2 - (tw + spin) / 2;
      if (spin) drawSpinner(canvas, x + 10, 29 + look.dy, turn.value % 1, look.opacity);
      drawRun(canvas, title, font, x + spin, 29 + look.dy, textPaint(Ink.page, look.opacity, look.blur));
    }
    canvas.restore();
    canvas.restore();
    return recorder.finishRecordingAsPicture();
  });
  return <WaveLive picture={picture} style={{ height: 58 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} />;
}

/** The design's home screen behind the sheet, as its Figma frame is: blurred,
    under a scrim. */
function PhantomBackdrop({ top }: { top: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.backdrop, { paddingTop: top + 10 }]}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Icon name="homeAvatar" />
          {["Home", "Trade", "Predict"].map((t, i) => (
            <View key={t} style={[styles.pill, i === 0 && { backgroundColor: "#AB9FF2" }]}>
              <Text style={[styles.pillText, i === 0 && { color: "#1C1C1C" }]}>{t}</Text>
            </View>
          ))}
        </View>
        <View style={{ marginTop: 34, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 22 }}>
            <Text style={{ fontFamily: Inter.medium, fontSize: 18, color: "#9A9A9A" }}>Account 3</Text>
            <Icon name="chevronDown" />
          </View>
          <Text style={{ fontFamily: Inter.bold, fontSize: 48, letterSpacing: -0.48, color: "white", height: 56 }}>€28.54</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: Inter.semibold, fontSize: 18, color: "#F0182E" }}>-€0.23</Text>
            <View style={{ backgroundColor: "#F0182E", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ fontFamily: Inter.semibold, fontSize: 17, color: "#1A0004" }}>-0.80%</Text>
            </View>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 9, marginTop: 28 }}>
          {[
            ["send", "Send"],
            ["deposit", "Deposit"],
          ].map(([icon, title]) => (
            <View key={title} style={styles.action}>
              <Icon name={icon as "send" | "deposit"} />
              <Text style={{ fontFamily: Inter.semibold, fontSize: 18, color: "#E6E6E6" }}>{title}</Text>
            </View>
          ))}
        </View>
        <View style={styles.cash}>
          <Icon name="cash" />
          <Text style={{ flex: 1, fontFamily: Inter.semibold, fontSize: 18, color: "white" }}>Cash</Text>
          <Text style={{ fontFamily: Inter.regular, fontSize: 18, color: "white" }}>€0.00</Text>
        </View>
      </View>
      <BlurView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.8)" }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheetSpot: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "flex-end", paddingHorizontal: 8, paddingBottom: 8 },
  sheet: { borderRadius: RADIUS, borderCurve: "continuous", overflow: "hidden", backgroundColor: Ink.sheet },
  border: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: RADIUS, borderCurve: "continuous", borderWidth: 1, borderColor: Ink.hairline },
  sheetContent: { backgroundColor: Ink.sheet, paddingTop: 29, paddingBottom: 21, paddingHorizontal: 21 },
  hero: { alignItems: "center", gap: 16 },
  tokenSlot: { width: 64, height: 64 },
  lines: { alignItems: "center", gap: 2 },
  amount: { fontFamily: Inter.medium, fontSize: 36, letterSpacing: -0.8, color: "white", height: 44, lineHeight: 44 },
  date: { fontFamily: Inter.regular, fontSize: 15, color: Ink.faint, height: 18, lineHeight: 18 },
  close: { position: "absolute", top: 20, right: 20 },
  closeHit: { position: "absolute", top: 20, right: 20, width: 42, height: 42, borderRadius: 21 },
  buttonHit: { position: "absolute", left: 21, right: 21, bottom: 21, height: 58, borderRadius: 29 },
  backdrop: { flex: 1, backgroundColor: "black", paddingHorizontal: 20 },
  pill: { width: 80, height: 40, borderRadius: 20, backgroundColor: "#171717", alignItems: "center", justifyContent: "center" },
  pillText: { fontFamily: Inter.medium, fontSize: 17, color: "#A8A8A8" },
  action: { flex: 1, height: 50, borderRadius: 25, backgroundColor: "#171717", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  cash: { marginTop: 24, height: 72, borderRadius: 24, backgroundColor: "#171717", flexDirection: "row", alignItems: "center", gap: 20, paddingLeft: 28, paddingRight: 24 },
});

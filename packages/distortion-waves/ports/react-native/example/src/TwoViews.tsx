/* Two views: the wave carries a review into a receipt — the library's other
   form, with `revealedContent`. Tap Confirm to send, Done to come back. */

import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DistortionWave, type ViewInstance } from "react-native-distortion-waves";
import { DetailsCard } from "./components";
import { useFrameStats } from "./bench";
import { DISPLAY_RADIUS, Ink, Inter } from "./theme";

export function TwoViews({ held, auto, look = "glow" }: { held?: number | null; auto?: boolean; look?: "glow" | "dither" }) {
  const insets = useSafeAreaInsets();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const button = useRef<ViewInstance>(null);
  useFrameStats("two", busy, !!auto);
  React.useEffect(() => {
    if (!auto || busy) return;
    const t = setTimeout(() => {
      setBusy(true);
      setSent((s) => !s);
    }, 1200);
    return () => clearTimeout(t);
  }, [auto, busy]);
  return (
    <DistortionWave
        look={look}
      style={StyleSheet.absoluteFill}
      revealed={sent}
      source={button}
      waveStyle={{ cornerRadius: DISPLAY_RADIUS }}
      scrub={held ?? null}
      onFinish={() => setBusy(false)}
      overlay={
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 14 }]} pointerEvents="box-none">
          <Pressable
            ref={button}
            disabled={busy}
            onPressIn={() => {
              setBusy(true);
              setSent((s) => !s);
            }}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{sent ? "Done" : "Confirm"}</Text>
          </Pressable>
        </View>
      }
      revealedContent={
        <View style={[styles.receipt, { paddingTop: insets.top + 120 }]}>
          <View style={styles.check}>
            <Text style={{ color: "white", fontSize: 30 }}>✓</Text>
          </View>
          <Text style={styles.title}>Sent</Text>
          <Text style={styles.sub}>$1,250.00 to Maya Chen</Text>
        </View>
      }
    >
      <View style={[styles.review, { paddingTop: insets.top + 120 }]}>
        <Text style={styles.amount}>$1,250.00</Text>
        <Text style={styles.sub}>Review the transfer</Text>
        <DetailsCard rows={[{ label: "From", value: "Everyday ·· 4821" }, { label: "To", value: "Maya Chen" }, { label: "Fee", value: "Free" }]} style={{ marginTop: 40 }} />
      </View>
    </DistortionWave>
  );
}

const styles = StyleSheet.create({
  review: { flex: 1, backgroundColor: Ink.page, paddingHorizontal: 20, alignItems: "stretch" },
  receipt: { flex: 1, backgroundColor: "#0E1A10", alignItems: "center" },
  amount: { fontFamily: Inter.medium, fontSize: 53, color: "white", textAlign: "center" },
  title: { fontFamily: Inter.medium, fontSize: 36, color: "white", marginTop: 24 },
  sub: { fontFamily: Inter.medium, fontSize: 17, color: Ink.faint, textAlign: "center", marginTop: 8 },
  check: { width: 72, height: 72, borderRadius: 36, backgroundColor: Ink.success, alignItems: "center", justifyContent: "center" },
  bottom: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 20 },
  button: { height: 58, borderRadius: 29, backgroundColor: Ink.button, alignItems: "center", justifyContent: "center" },
  buttonText: { fontFamily: Inter.medium, fontSize: 17, color: Ink.page },
});

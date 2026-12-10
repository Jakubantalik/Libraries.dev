/* Distortion waves for React Native — the demo, mirroring the SwiftUI demo in
   Waves/Demo: Send money (vertical), the USDC sheet (center) and Horizontal, plus
   Two views, the library's other form: a review carried into a receipt.
   Swipe left anywhere to go on to the next one.

   For screenshots and tuning, open it with a link:
     exp://127.0.0.1:8081/--/?proto=usdc&p=0.3    holds the wave at 0.3
     exp://127.0.0.1:8081/--/?proto=send&sent=1   shows the success state
     exp://127.0.0.1:8081/--/?proto=send&auto=1   plays again and again, logging frame times
     exp://127.0.0.1:8081/--/?proto=send&stats=1  logs the frame times of each wave you start
     exp://127.0.0.1:8081/--/?proto=send&look=dither  the dither look (or the switch at the top) */

import React, { useEffect, useMemo, useState } from "react";
import { Linking, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { SendMoney } from "./src/SendMoney";
import { UsdcPrototype } from "./src/Usdc";
import { TwoViews } from "./src/TwoViews";
import { FONT_FILES, Ink, Inter } from "./src/theme";

const PROTOTYPES = ["send", "usdc", "horizontal", "two"] as const;
type Prototype = (typeof PROTOTYPES)[number];

interface Launch {
  proto: Prototype;
  progress: number | null;
  sent: boolean;
  auto: boolean;
  stats: boolean;
  look: Look;
}

type Look = "glow" | "dither";

function parse(url: string | null | undefined): Partial<Launch> {
  if (!url) return {};
  const q = url.split("?")[1];
  if (!q) return {};
  const params = new Map(q.split("&").map((kv) => kv.split("=") as [string, string]));
  const proto = params.get("proto") as Prototype | undefined;
  const p = params.get("p");
  return {
    proto: proto && PROTOTYPES.includes(proto) ? proto : undefined,
    progress: p != null && p !== "" && isFinite(Number(p)) ? Number(p) : null,
    sent: params.get("sent") === "1",
    auto: params.get("auto") === "1",
    stats: params.get("stats") === "1",
    look: params.get("look") === "dither" ? ("dither" as const) : undefined,
  };
}

export default function App() {
  const [fontsLoaded] = useFonts(FONT_FILES);
  const [launch, setLaunch] = useState<Launch>({ proto: "send", progress: null, sent: false, auto: false, stats: false, look: "glow" });
  // Bumped to remount the prototype, as a new link or a swipe asks.
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const apply = (url: string | null | undefined) => {
      const got = parse(url);
      if (!url || !url.includes("?")) return;
      setLaunch({ proto: got.proto ?? "send", progress: got.progress ?? null, sent: !!got.sent, auto: !!got.auto, stats: !!got.stats, look: got.look ?? "glow" });
      setEpoch((e) => e + 1);
    };
    Linking.getInitialURL().then(apply);
    const sub = Linking.addEventListener("url", (e) => apply(e.url));
    return () => sub.remove();
  }, []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -30 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
          if (g.dx < -60 || g.vx < -0.5) {
            setLaunch((l) => ({ proto: PROTOTYPES[(PROTOTYPES.indexOf(l.proto) + 1) % PROTOTYPES.length], progress: null, sent: false, auto: false, stats: false, look: l.look }));
            setEpoch((e) => e + 1);
          }
        },
      }),
    [],
  );

  return (
    <SafeAreaProvider>
      <View style={styles.page} {...pan.panHandlers}>
        <StatusBar style="light" />
        {fontsLoaded && <LookSwitch look={launch.look} onChange={(look) => setLaunch((l) => ({ ...l, look }))} />}
        {fontsLoaded &&
          (launch.proto === "two" ? (
            <TwoViews key={epoch} held={launch.progress} auto={launch.auto} look={launch.look} />
          ) : launch.proto === "usdc" ? (
            <UsdcPrototype key={epoch} held={launch.progress} heldSent={launch.sent} auto={launch.auto} look={launch.look} />
          ) : (
            <SendMoney key={epoch} type={launch.proto === "horizontal" ? "horizontal" : "vertical"} held={launch.progress} heldSent={launch.sent} auto={launch.auto} stats={launch.stats} look={launch.look} />
          ))}
      </View>
    </SafeAreaProvider>
  );
}

/** Glow or dither, at the top of the screen. */
function LookSwitch({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const top = useSafeAreaInsets().top;
  return (
    <View style={[styles.switch, { top: top + 12 }]} pointerEvents="box-none">
      <View style={styles.track}>
        {(["glow", "dither"] as const).map((l) => (
          <Pressable key={l} onPress={() => onChange(l)} style={[styles.option, look === l && styles.optionOn]}>
            <Text style={[styles.optionText, look === l && styles.optionTextOn]}>{l === "glow" ? "Glow" : "Dither"}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Ink.page },
  switch: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 10 },
  track: { flexDirection: "row", padding: 3, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.08)" },
  option: { paddingHorizontal: 14, height: 30, borderRadius: 15, justifyContent: "center" },
  optionOn: { backgroundColor: "rgba(255,255,255,0.16)" },
  optionText: { fontFamily: Inter.medium, fontSize: 14, color: Ink.faint },
  optionTextOn: { color: "white" },
});

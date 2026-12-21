/* Frame times on the UI thread while a wave plays, for the demo's autoplay
   bench (?auto=1). Every frame's gap from the last is kept while `active`;
   when it goes off, a line goes to the Metro log:

     BENCH send frames 219 median 16.7 p95 16.8 max 33.4 late 1

   `late` counts the frames that took more than 1.5 of the display's frame. */

import { useEffect, useRef } from "react";
import { useFrameCallback, useSharedValue } from "react-native-reanimated";

export function useFrameStats(label: string, active: boolean, enabled: boolean) {
  const gaps = useSharedValue<number[]>([]);
  const times = useSharedValue<number[]>([]);
  const on = useSharedValue(false);
  const runs = useRef(0);

  const report = (d: number[]) => {
    if (d.length < 5) return;
    const s = [...d].sort((a, b) => a - b);
    const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    const frame = q(0.5);
    const late = d.filter((x) => x > frame * 1.5).length;
    runs.current++;
    console.log(
      `BENCH ${label} run ${runs.current} frames ${d.length} median ${q(0.5).toFixed(1)} p95 ${q(0.95).toFixed(1)} max ${s[s.length - 1].toFixed(1)} late ${late}`,
    );
  };

  useFrameCallback((f) => {
    "worklet";
    if (on.value && f.timeSincePreviousFrame != null) {
      gaps.value.push(f.timeSincePreviousFrame);
      times.value.push(f.timestamp);
    }
  }, enabled);

  useEffect(() => {
    if (!enabled) return;
    if (active) {
      gaps.value = [];
      times.value = [];
      on.value = true;
    } else if (on.value) {
      on.value = false;
      const d = gaps.value.slice(1);
      const t = times.value.slice(1);
      gaps.value = [];
      report(d);
      const t0 = times.value[0] ?? 0;
      const stalls = d.map((g, i) => [g, (t[i] - g - t0) / 1000] as const).filter(([g]) => g > 25);
      if (stalls.length) console.log(`BENCH ${label} stalls`, stalls.map(([g, at]) => `${g.toFixed(0)}ms@${at.toFixed(2)}s`).join(" "));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, enabled]);
}
